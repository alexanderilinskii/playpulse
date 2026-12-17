import { scan } from '../src/signals.js'
import { execute } from '../src/tasks.js'
import { createLoader, collectGame, pause } from '../src/metacritic.js'
import { claim, complete, initSample, start, status, putVideo, videoBacklog } from '../src/store.js'
import { sqlite } from './sqlite.js'
import { videoSummary } from '../src/video.js'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import sample from '../sample/catalog.json' with { type: 'json' }

const env = process.env
const remote = env.PLAYPULSE_URL
if (remote && (!env.PLAYPULSE_KEY || new URL(remote).protocol !== 'https:'))
  throw Error('HTTPS endpoint and key required')
async function call(action, payload = {}) {
  const response = await fetch(new URL('/api/internal/' + action, remote), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.PLAYPULSE_KEY },
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw Error('Import endpoint HTTP ' + response.status)
  return response.json()
}
if (process.argv.includes('--missing-surveys')) {
  if (!remote) throw Error('Requires the hosted catalog')
  const load = createLoader(800)
  const games = await call('missing-surveys')
  let saved = 0
  for (const game of games) {
    try {
      const { reviews } = await collectGame(game.slug, load)
      const survey = scan(reviews)
      if (await call('attach-survey', { ...game, survey })) saved++
      console.log(
        game.slug,
        survey.counts.reduce((s, c) => s + c.total, 0),
        'texts',
      )
    } catch (e) {
      console.warn('Skipped', game.slug, e.message.slice(0, 100))
    }
  }
  console.log('Added topic analysis', saved, '/', games.length)
  process.exit(saved === games.length ? 0 : 1)
}
const db = remote ? null : sqlite()
if (db) await initSample(db, sample)
const inspect = () =>
  remote
    ? fetch(new URL('/api/status', remote), { signal: AbortSignal.timeout(20000) }).then((r) => r.json())
    : status(db)
const batch = remote ? await call('start') : await start(db, 'schedule')
const load = createLoader(850)
const videos = []
const skip = !batch && (await inspect()).runs[0]?.status !== 'running'
if (skip) {
  console.log('This UTC hour was already processed')
}
for (let i = 0; !skip && i < 120; i++) {
  const job = remote ? await call('claim') : await claim(db)
  if (!job) {
    if ((await inspect()).runs[0]?.status !== 'running') break
    await pause(3000)
    continue
  }
  const result = await execute(job, env, load, sample)
  const saved = remote ? await call('complete', { job, result }) : await complete(db, job, result)
  if (!saved) throw Error('Lease expired')
  if (result.game) videos.push({ slug: result.game.slug, title: result.game.title })
  console.log(job.slug || 'listing', result.error || 'ok')
}
const run = (await inspect()).runs[0]
console.log('Result:', run.status, run.done, '/', run.target)
if (run.status === 'failed' || run.status === 'running') process.exitCode = 1

if (env.VIDEO === 'on') {
  // Include manual imports even if no scheduled batch was due in this hour.
  const backlog = remote ? await call('backlog') : await videoBacklog(db)
  for (const g of backlog)
    if (!videos.some((item) => item.slug === g.slug) && videos.length < 30) videos.push(g)
}
if (env.VIDEO === 'on' && videos.length) {
  const child = spawn(env.PYTHON || 'python3', ['video/find.py'], {
    stdio: ['pipe', 'inherit', 'inherit'],
    env: { PATH: env.PATH, HOME: env.HOME, PYTHONIOENCODING: 'utf-8' },
  })
  child.stdin.end(JSON.stringify(videos))
  const code = await new Promise((resolve) => {
    child.once('error', () => resolve(1))
    child.once('close', resolve)
  })
  if (code) console.warn('Video processing unavailable')
  for (const { slug } of videos) {
    try {
      const input = JSON.parse(await readFile('data/video/' + slug + '.json', 'utf8'))
      const video = await videoSummary(input, env)
      if (remote) await call('video', { slug, video })
      else await putVideo(db, slug, video)
    } catch {
      console.warn('No video result:', slug)
    }
  }
}
db?.close()
