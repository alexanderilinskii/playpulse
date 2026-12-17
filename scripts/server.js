import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { sqlite } from './sqlite.js'
import { start, initSample } from '../src/store.js'
import { step } from '../src/tasks.js'
import sample from '../sample/catalog.json' with { type: 'json' }
import './build.js'

const worker = (await import('../dist/server/index.js')).default
const DB = sqlite()
const env = {
  ...process.env,
  DB,
  drain: async () => {
    while (await step(DB, env, sample)) {
      /* until queue empty or another process owns the lease */
    }
  },
}
const ctx = { waitUntil: (p) => p.catch((e) => console.error(e.message)) }
await initSample(DB, sample)
const port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  try {
    const body = ['GET', 'HEAD'].includes(req.method)
      ? {}
      : { body: Readable.toWeb(req), duplex: 'half' }
    const request = new Request('http://' + req.headers.host + req.url, {
      method: req.method,
      headers: req.headers,
      ...body,
    })
    const response = await worker.fetch(request, env, ctx)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(400)
    res.end()
  }
}).listen(port, process.env.HOST || '127.0.0.1', () => console.log('http://127.0.0.1:' + port))

if (process.env.SCHEDULE !== 'off') {
  const tick = async () => {
    await start(DB, 'schedule')
    await env.drain()
  }
  ctx.waitUntil(tick())
  setInterval(() => ctx.waitUntil(tick()), 60000)
}
