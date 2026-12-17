import { start, status, records, claim, complete, putVideo, videoBacklog, initSample } from './store.js'
import { similar } from './insights.js'
import { slugOK } from './metacritic.js'
import { step } from './tasks.js'

const json = (value, code = 200) =>
  Response.json(value, { status: code, headers: { 'Cache-Control': 'no-store' } })
const denied = () => json({ error: 'Доступ закрыт' }, 403)

export async function api(req, env, ctx, sample) {
  const db = env.DB
  const { pathname: path, origin } = new URL(req.url)
  if (req.method === 'GET') {
    if (path === '/api/status') return json(await status(db))
    if (path === '/api/games') {
      await initSample(db, sample)
      const games = await records(db)
      return json(
        games.map(({ description, critics, users, series, video, ...g }) => ({
          ...g,
          hasVideo: !!video?.text,
          reviewCount: critics.count + users.count,
        })),
      )
    }
    const slug = path.split('/')[3]
    if (path === '/api/games/' + slug && slugOK(slug)) {
      const games = await records(db)
      const game = games.find((g) => g.slug === slug)
      if (game) return json({ ...game, similar: similar(game, games) })
    }
    return json({ error: 'Нет такой записи' }, 404)
  }
  if (req.method !== 'POST') return json({}, 405)
  if (path.startsWith('/api/internal/')) {
    if (!env.PLAYPULSE_KEY || req.headers.get('Authorization') !== 'Bearer ' + env.PLAYPULSE_KEY)
      return denied()
    if (Number(req.headers.get('Content-Length')) > 256000) return json({}, 413)
    const body = await req.json()
    if (path === '/api/internal/backlog') return json(await videoBacklog(db))
    if (path === '/api/internal/start') return json(await start(db, 'schedule'))
    if (path === '/api/internal/claim') return json(await claim(db))
    if (path === '/api/internal/complete') return json(await complete(db, body.job, body.result))
    if (path === '/api/internal/video' && slugOK(body.slug)) {
      await putVideo(db, body.slug, body.video)
      return json({ ok: true })
    }
    return json({}, 404)
  }
  if (
    req.headers.get('X-Playpulse') !== '1' ||
    (req.headers.get('Origin') && req.headers.get('Origin') !== origin)
  )
    return denied()
  if (path === '/api/run') {
    const run = await start(db)
    if (!run)
      return json({ error: 'Импорт уже запущен или прошло меньше двух минут с прошлого запуска.' }, 409)
    if (env.drain) ctx.waitUntil(env.drain())
    else ctx.waitUntil(step(db, env, sample))
    return json(run, 202)
  }
  if (path === '/api/step') {
    const latest = (await status(db)).runs[0]
    if (!env.drain && latest?.status === 'running' && latest.trigger === 'manual' && !latest.busy) {
      ctx.waitUntil(step(db, env, sample))
    }
    return json({ ok: true })
  }
  return json({}, 404)
}
