import { version, validAnalysis } from './intelligence.js'
import snapshots from '../sample/surveys.json' with { type: 'json' }
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)
const json = JSON.stringify
const sql = (db, q, ...params) => (params.length ? db.prepare(q).bind(...params) : db.prepare(q))
const rows = async (db, q, ...params) => (await sql(db, q, ...params).all()).results
const first = (db, q, ...params) => sql(db, q, ...params).first()

export async function initSample(db, sample) {
  if (await first(db, 'SELECT 1 FROM games LIMIT 1')) return
  await db.batch(
    sample.map((game) =>
      sql(
        db,
        'INSERT OR IGNORE INTO games(slug,day,updated,record) VALUES(?,?,?,?)',
        game.slug,
        'sample',
        game.updated,
        json(game),
      ),
    ),
  )
}

export async function records(db) {
  return (await rows(db, 'SELECT record,updated FROM games ORDER BY updated DESC, slug')).map((row) => ({
    ...JSON.parse(row.record),
    updated: row.updated,
  }))
}

export async function getGame(db, slug) {
  const row = await first(db, 'SELECT record,updated FROM games WHERE slug=?', slug)
  return row ? { ...JSON.parse(row.record), updated: row.updated } : null
}

export async function status(db, now = Date.now()) {
  const runs = await rows(db, 'SELECT * FROM runs ORDER BY started DESC LIMIT 10')
  const counts = await first(
    db,
    `SELECT COUNT(*) AS total,
    COUNT(CASE WHEN day=? THEN 1 END) AS today,
    COUNT(json_extract(record,'$.video.text')) AS videos,
    COUNT(CASE WHEN json_extract(record,'$.video.state') IS NULL THEN 1 END) AS pending
    FROM games`,
    dayOf(now),
  )
  return {
    ...counts,
    now,
    runs: runs.map(({ queue, log, lease, expires, ...r }) => {
      const events = JSON.parse(log),
        ids = JSON.parse(queue)
      const done = events.filter((e) => e.ok).length
      return {
        ...r,
        events,
        done,
        failed: events.length - done,
        target: ids?.length ?? 20,
        busy: !!lease && expires > now,
        current: r.status === 'running' ? ids?.[events.length] || null : null,
      }
    }),
  }
}

// A partial unique index arbitrates two simultaneous triggers even across Worker isolates.
export async function start(db, trigger = 'manual', now = Date.now(), cooldown = 120000) {
  const day = dayOf(now)
  const id = crypto.randomUUID()
  await db.batch([
    sql(
      db,
      "UPDATE runs SET status='interrupted',lease=NULL WHERE status='running' AND (heartbeat<? OR day!=?)",
      now - 240000,
      day,
    ),
    sql(
      db,
      "INSERT OR IGNORE INTO runs(id,day,trigger,source,started,heartbeat) SELECT ?,?,?,CASE WHEN EXISTS(SELECT 1 FROM games WHERE day=?) THEN 'See All' ELSE 'New Releases' END,?,? WHERE NOT EXISTS(SELECT 1 FROM runs WHERE trigger='manual' AND started>?)",
      id,
      day,
      trigger,
      day,
      now,
      now,
      trigger === 'manual' ? now - cooldown : now + 1,
    ),
    sql(db, 'DELETE FROM runs WHERE started < ? AND status != ?', now - 30 * 86400000, 'running'),
  ])
  return await first(db, 'SELECT id FROM runs WHERE id=?', id)
}

export async function claim(db, now = Date.now()) {
  const key = crypto.randomUUID()
  const r = await first(
    db,
    "UPDATE runs SET lease=?,expires=?,heartbeat=? WHERE status='running' AND expires<=? AND day=? RETURNING *",
    key,
    now + 150000,
    now,
    now,
    dayOf(now),
  )
  if (!r) return null
  const slug = JSON.parse(r.queue)?.[JSON.parse(r.log).length]
  const seen = slug
    ? null
    : (await rows(db, 'SELECT slug FROM games WHERE day=?', r.day)).map((x) => x.slug)
  return { id: r.id, key, slug, seen }
}

// Guard BOTH writes with the lease. A worker that timed out cannot overwrite a newer result.
export async function complete(db, { id, key }, { queue, game, error }, now = Date.now()) {
  const r = await first(
    db,
    "SELECT * FROM runs WHERE id=? AND lease=? AND status='running' AND expires>? AND day=?",
    id,
    key,
    now,
    dayOf(now),
  )
  if (!r) return false
  const events = JSON.parse(r.log),
    list = JSON.parse(r.queue)
  const statements = []
  let state = 'running'
  if (!list && !error) {
    if (!queue?.length || queue.length > 20 || new Set(queue).size !== queue.length)
      throw Error('Ошибка очереди')
  } else {
    const slug = list?.[events.length]
    if (!error) {
      if (!slug || game.slug !== slug) throw Error('Ответ не совпадает с очередью')
      const old = await getGame(db, slug)
      if (game.survey) {
        // Keep one real observation per UTC day. Missing ratings are never zeros.
        const history = new Map((old?.history || []).map((h) => [h.day, h]))
        const first = snapshots[slug]
        if (!old?.survey && first?.survey && first.at <= now)
          history.set(dayOf(first.at), { day: dayOf(first.at), ...first.survey.mood })
        if (old?.survey && old.updated)
          history.set(dayOf(old.survey.at ?? old.updated), {
            day: dayOf(old.survey.at ?? old.updated),
            ...old.survey.mood,
          })
        history.set(r.day, { day: r.day, ...game.survey.mood })
        game = {
          ...game,
          history: [...history.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-30),
        }
      }
      if (old) {
        if (!game.video || (old.video?.text && !game.video.text)) game.video = old.video
        for (const p of game.platforms.filter((p) => !p.checked)) {
          const prev = old.platforms.find((x) => x.slug === p.slug)
          if (prev?.user != null) {
            p.user = prev.user
            p.stale = true
          }
        }
      }
      statements.push(
        sql(
          db,
          'INSERT INTO games(slug,day,updated,record) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM runs WHERE id=? AND lease=?) ON CONFLICT(slug) DO UPDATE SET day=excluded.day,updated=excluded.updated,record=excluded.record',
          slug,
          r.day,
          now,
          json(game),
          id,
          key,
        ),
      )
    }
    events.push({
      at: now,
      slug,
      ok: !error,
      title: game?.title,
      error: error?.slice(0, 150),
      incomplete: game?.platforms.filter((p) => !p.checked).length,
    })
    if (!list || events.length === list.length)
      state = !events.some((e) => e.ok)
        ? 'failed'
        : events.some((e) => !e.ok || e.incomplete) || list.length < 20
          ? 'partial'
          : 'done'
  }
  statements.push(
    sql(
      db,
      'UPDATE runs SET heartbeat=?,lease=NULL,expires=0,status=?,log=?,queue=? WHERE id=? AND lease=?',
      now,
      state,
      json(events),
      json(list || queue || null),
      id,
      key,
    ),
  )
  await db.batch(statements)
  return true
}

export async function videoBacklog(db) {
  return rows(
    db,
    `SELECT slug, json_extract(record,'$.title') AS title FROM games
    WHERE json_extract(record,'$.video.state') IS NULL ORDER BY updated LIMIT 30`,
  )
}
export async function putVideo(db, slug, video) {
  if (video.id && !/^[\w-]{11}$/.test(video.id)) throw Error('Некорректный ID видео')
  await sql(
    db,
    "UPDATE games SET record=json_set(record,'$.video',json(?)) WHERE slug=? AND (json_extract(record,'$.video.text') IS NULL OR ?=1)",
    json(video),
    slug,
    video.text ? 1 : 0,
  ).run()
}

// Catch up catalog entries imported before topic analysis was introduced.
// Do not spend a daily import slot or write over a concurrent scheduled refresh.
export async function missingSurveys(db) {
  const candidates = await rows(
    db,
    "SELECT slug,updated FROM games WHERE json_type(record,'$.survey') IS NULL ORDER BY updated,slug LIMIT 60",
  )
  return candidates.filter((g) => !Object.hasOwn(snapshots, g.slug)).slice(0, 40)
}
export async function attachSurvey(db, { slug, updated, survey }, now = Date.now()) {
  if (
    !Number.isFinite(updated) ||
    !Array.isArray(survey?.counts) ||
    !Array.isArray(survey.groups) ||
    !survey.mood
  )
    return false
  const result = await sql(
    db,
    "UPDATE games SET record=json_remove(json_set(record,'$.survey',json(?)),'$.ai') WHERE slug=? AND updated=? AND json_type(record,'$.survey') IS NULL",
    json({ ...survey, at: now }),
    slug,
    updated,
  ).run()
  return (result.meta?.changes ?? result.changes) === 1
}

// Attach only to the exact revision that provided the evidence. A later import
// replaces the entire record and automatically puts the new revision in the queue.
export async function pendingAI(db) {
  const list = await rows(
    db,
    `SELECT record,updated FROM games
 WHERE COALESCE(json_extract(record,'$.ai.version'),0)<>? ORDER BY updated,slug LIMIT 40`,
    version,
  )
  return list.map(({ record, updated }) => withSurvey({ ...JSON.parse(record), updated }))
}
export function withSurvey(game) {
  return { ...game, survey: game.survey || snapshots[game.slug]?.survey || null }
}
export async function attachAI(db, { slug, updated, ai }) {
  const g = await getGame(db, slug)
  if (!g || !Number.isFinite(updated) || g.updated !== updated || !validAnalysis(withSurvey(g), ai))
    return false
  const result = await sql(
    db,
    `UPDATE games SET record=json_set(record,'$.ai',json(?)) WHERE slug=? AND updated=?
 AND COALESCE(json_extract(record,'$.ai.version'),0)<>?`,
    json(ai),
    slug,
    updated,
    version,
  ).run()
  return (result.meta?.changes ?? result.changes) === 1
}
