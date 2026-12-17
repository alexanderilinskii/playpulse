import bundled from '../sample/analysis.json' with { type: 'json' }
import { signature, version, highlights } from './intelligence.js'
import { pendingAI, attachAI, withSurvey } from './store.js'
import surveys from '../sample/surveys.json' with { type: 'json' }
import {
  missingSurveys,
  attachSurvey,
  start,
  status,
  records,
  claim,
  complete,
  putVideo,
  videoBacklog,
  initSample,
} from './store.js'
import { similar } from './insights.js'
import { slugOK } from './metacritic.js'
import { step } from './tasks.js'

const json = (value, code = 200) =>
  Response.json(value, { status: code, headers: { 'Cache-Control': 'no-store' } })
const denied = () => json({ error: 'Доступ закрыт' }, 403)

function intelligence(game) {
  const ai = game.ai || bundled[game.slug]
  return ai?.version === version && ai.signature === signature(withSurvey(game)) ? ai : null
}

export async function api(req, env, ctx, sample) {
  const db = env.DB
  const { pathname: path, origin } = new URL(req.url)
  if (req.method === 'GET') {
    if (path === '/api/status') return json(await status(db))
    if (path === '/api/index') {
      await initSample(db, sample)
      return json(
        Object.fromEntries(
          (await records(db)).map((g) => [
            g.slug,
            { updated: g.updated, index: intelligence(g)?.index || [] },
          ]),
        ),
      )
    }
    if (path === '/api/research') {
      await initSample(db, sample)
      const games = await records(db)
      return json(
        games.map((game) => {
          const { slug, users, critics, history, updated, survey, video } = game
          const ai = intelligence(game)
          const snapshot = survey ? null : surveys[slug]
          const source = survey || snapshot?.survey || null
          const at = survey ? (survey.at ?? updated) : snapshot?.at
          return {
            slug,
            updated,
            plans: ai?.plans,
            indexed: ai?.index.length,
            users,
            critics,
            video: video?.text ? video : null,
            survey: source,
            snapshot: !!snapshot,
            at,
            history: history?.length
              ? history
              : source
                ? [{ day: new Date(at).toISOString().slice(0, 10), ...source.mood }]
                : [],
          }
        }),
      )
    }
    if (path === '/api/games') {
      await initSample(db, sample)
      const games = await records(db)
      return json(
        games.map(({ description, critics, users, series, video, history, survey, ai, ...g }) => ({
          ...g,
          hasVideo: !!video?.text,
          reviewCount: critics.count + users.count,
        })),
      )
    }
    const slug = path.split('/')[3]
    if (path === '/api/games/' + slug && slugOK(slug)) {
      const games = (await records(db)).map((g) => ({ ...g, ai: intelligence(g) }))
      const game = games.find((g) => g.slug === slug)
      if (game)
        return json({
          ...game,
          ai: undefined,
          highlights: highlights(withSurvey(game)),
          similar: similar(game, games),
        })
    }
    return json({ error: 'Нет такой записи' }, 404)
  }
  if (req.method !== 'POST') return json({}, 405)
  if (path.startsWith('/api/internal/')) {
    if (!env.PLAYPULSE_KEY || req.headers.get('Authorization') !== 'Bearer ' + env.PLAYPULSE_KEY)
      return denied()
    if (Number(req.headers.get('Content-Length')) > 256000) return json({}, 413)
    const body = await req.json()
    if (path === '/api/internal/pending-ai') return json(await pendingAI(db))
    if (path === '/api/internal/attach-ai' && slugOK(body.slug)) return json(await attachAI(db, body))
    if (path === '/api/internal/missing-surveys') return json(await missingSurveys(db))
    if (path === '/api/internal/attach-survey' && slugOK(body.slug))
      return json(await attachSurvey(db, body))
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
