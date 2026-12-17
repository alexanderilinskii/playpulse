// Only this process needs the catalog credential. Model inference is separate.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { sqlite } from './sqlite.js'
import { initSample, attachAI, pendingAI } from '../src/store.js'
import sample from '../sample/catalog.json' with { type: 'json' }
const { PLAYPULSE_URL: url, PLAYPULSE_KEY: key } = process.env
if (url && (!key || new URL(url).protocol !== 'https:')) throw Error('HTTPS and import key required')
const db = url ? null : sqlite()
if (db) await initSample(db, sample)
async function call(action, body = {}) {
  const res = await fetch(new URL('/api/internal/' + action, url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify(body),
  })
  if (!res.ok) throw Error(action + ' HTTP ' + res.status)
  return res.json()
}
if (process.argv.includes('--save')) {
  const games = JSON.parse(await readFile('data/pending.json', 'utf8'))
  const results = JSON.parse(await readFile('data/analysis.json', 'utf8'))
  let saved = 0
  for (const { slug, updated } of games) {
    if (!results[slug]) continue
    const body = { slug, updated, ai: results[slug] }
    if (url ? await call('attach-ai', body) : await attachAI(db, body)) saved++
  }
  console.log('AI saved', saved, '/', games.length)
  if (games.length && !saved) process.exitCode = 1
} else {
  await mkdir('data', { recursive: true })
  const games = url ? await call('pending-ai') : await pendingAI(db)
  await writeFile('data/pending.json', JSON.stringify(games))
  await writeFile('data/analysis.json', '{}')
  console.log('AI backlog', games.length)
}
db?.close()
