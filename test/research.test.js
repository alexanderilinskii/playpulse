import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scan, report, ticket, jira, detect } from '../src/signals.js'
import { ask, gap, questions } from '../src/research.js'
import { evaluate } from '../src/quality.js'
import { summarize, extract } from '../src/insights.js'
import { videoSummary } from '../src/video.js'
import { api } from '../src/api.js'
import { sqlite } from '../scripts/sqlite.js'
import { start, claim, complete, getGame } from '../src/store.js'
import sample from '../sample/catalog.json' with { type: 'json' }
import surveys from '../sample/surveys.json' with { type: 'json' }

const games = sample.map((g) => ({ ...g, ...surveys[g.slug] }))
const stage = games.find((g) => g.slug === 'stage-tour')
test('Stage Tour has five mentions and counts authors separately on each platform', () => {
  const ps = report(stage.survey, 'crash', 'PlayStation 5')
  assert.deepEqual(ps.users, { hits: 2, total: 13 })
  assert.deepEqual(ps.critics, { hits: 1, total: 9 })
  assert.equal(ps.priority, 3)
  assert.equal(report(stage.survey, 'crash').hits, 5)
  assert.equal(report(stage.survey, 'crash', 'Nintendo Switch 2').total, 5)
  assert.equal(ticket(stage, 'crash', 'Nintendo Switch 2'), null)
  const csv = jira(ticket(stage, 'crash', 'PlayStation 5'))
  assert.match(csv, /crashes to dashboard/)
  assert.doesNotMatch(csv, /Xbox/)
  assert.match(csv, /Task","High"/)
  assert.match(jira({ summary: '=cmd', details: '"check"', priority: 'Low' }), /'=cmd","""check"""/)
})
test('deduplicated texts give one vote per topic, independent of mention count', () => {
  const row = { text: 'Crashing twice! Crashed again. Frames drop.', score: 3, platform: 'PC' }
  const survey = scan({ users: [row, row], critics: [] })
  assert.equal(report(survey, 'crash').hits, 1)
  assert.equal(report(survey, 'performance').hits, 1)
  assert.deepEqual(survey.mood, { total: 1, positive: 0, negative: 1 })
})
test('diagnostic preserves the first run and subsequent regression score', () => {
  const { trials, before, initial, now, correct } = evaluate()
  assert.equal(trials.length, 14)
  assert.equal(before.tp, 2)
  assert.equal(initial.fp, 1)
  assert.equal(initial.fn, 1)
  assert.equal(now.tp, 6)
  assert.equal(correct, 14)
  assert.equal(evaluate('dev').correct, 28)
})
test('no invented reports for FPS genre, negation, crashes in racing games or resolved issues', () => {
  for (const t of [
    'I love playing FPS games.',
    'Игра не вылетает.',
    'No crashes here.',
    'The cars crashed into each other.',
    'They fixed all crashes.',
    'Вылетов нет, кнопки можно переназначить.',
  ])
    assert.equal(detect(t).size, 0, t)
  assert.equal(extract([{ text: 'I enjoy playing FPS games.' }]).pro, null)
  assert.equal(extract([{ text: 'I did not enjoy the combat.' }]).pro, null)
  assert.ok(detect('I keep losing connection to the server.').has('network'))
})
test('local citation includes the relevant statement even after a long introduction', async () => {
  const text =
    'I bought this on release after reading all the early announcements. The controls are great. Crashed three times.'
  const r = await summarize([{ text, score: 2, platform: 'PC' }])
  assert.equal(r.pro.quote, 'The controls are great')
  assert.ok(r.con.quote.includes('Crashed'))
  for (const side of [r.pro, r.con]) assert.ok(text.includes(side.quote))
})
test('extracts a time-linked opinion from local Whisper segments', async () => {
  const r = await videoSummary(
    { asr: 'Whisper', segments: [{ sec: 2, text: 'I really like the combat in this game.' }] },
    {},
  )
  assert.equal(r.sec, 2)
  assert.match(r.text, /хвалит сражения/)
})
test('sample questions return grounded records; unknown queries abstain', () => {
  for (const q of questions) assert.ok(ask(games, q).docs.length, q)
  assert.equal(ask(games, 'zxvxyz12345').docs.length, 0)
  const answer = ask(games, 'Что пишут о вылетах в Stage Tour?')
  assert.equal(answer.docs.length, 5)
  assert.match(answer.summary, /4 из 28/)
  for (const d of answer.docs)
    assert.ok(
      stage.survey.groups.some(
        (g) => g.platform === d.platform && g.examples.some((e) => e.quote === d.quote),
      ),
    )
  assert.ok(
    ask(games, 'На что жалуются игроки на PS5?').docs.every(
      (d) => d.platform === 'PlayStation 5' && d.role === 'users',
    ),
  )
  assert.ok(ask(games, 'Что хвалят в RPG?').docs.every((d) => /RPG/i.test(d.game.genres.join())))
})
test('compare scores only on the same platform, ignoring stale and absent scores', () => {
  assert.equal(gap(stage, 'PC'), undefined)
  assert.equal(gap(stage, 'PlayStation 5').d, 25)
  assert.equal(
    gap({
      platforms: [
        { meta: 99, user: 1, stale: true },
        { meta: null, user: 2 },
      ],
    }),
    undefined,
  )
})
test('research API serves a dated fallback without original reviews or transcript text', async (t) => {
  const DB = sqlite(':memory:')
  t.after(() => DB.close())
  const get = async (path) =>
    (await api(new Request('https://site.example/api/' + path), { DB }, {}, sample)).json()
  const result = await get('research')
  assert.equal(result.length, 20)
  assert.equal(
    result.reduce((sum, x) => sum + x.survey.counts.reduce((n, c) => n + c.total, 0), 0),
    386,
  )
  assert.ok(result.every((g) => g.snapshot && g.at && !g.reviews && !g.video?.segments))
  assert.ok((await get('games')).every((g) => !g.survey && !g.history))
})
test('daily history retains only the latest 30 real UTC day observations', async (t) => {
  const db = sqlite(':memory:')
  t.after(() => db.close())
  for (let i = 0; i < 32; i++) {
    const now = Date.UTC(2027, 0, i + 1)
    await start(db, 'schedule', now)
    await complete(db, await claim(db, now), { queue: [stage.slug] }, now)
    await complete(db, await claim(db, now), { game: stage }, now)
  }
  const { history } = await getGame(db, stage.slug)
  assert.equal(history.length, 30)
  assert.equal(history[0].day, '2027-01-03')
  assert.equal(history.at(-1).day, '2027-02-01')
  assert.equal(history.at(-1).total, 28)
})

test('legacy analysis is protected, idempotent and cannot rewrite other card fields', async (t) => {
  const DB = sqlite(':memory:')
  t.after(() => DB.close())
  const item = { ...sample[1], slug: 'legacy' }
  const request = async (path, data = {}, token = 'test') =>
    api(
      new Request('https://app.example/api/internal/' + path, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: JSON.stringify(data),
      }),
      { DB, PLAYPULSE_KEY: 'test' },
      {},
      [],
    )
  await api(new Request('https://app.example/api/games'), { DB }, {}, [item, sample[0]])
  assert.equal((await request('missing-surveys', {}, 'other')).status, 403)
  const pending = await (await request('missing-surveys')).json()
  assert.deepEqual(pending, [{ slug: 'legacy', updated: item.updated }])
  const attach = async (updated) =>
    (await request('attach-survey', { slug: 'legacy', updated, survey: stage.survey })).json()
  assert.equal(await attach(item.updated - 1), false)
  assert.equal(await attach(item.updated), true)
  assert.equal(await attach(item.updated), false)
  const { survey, ...rest } = await getGame(DB, item.slug)
  assert.deepEqual(rest, item)
  assert.ok(survey.at)
  assert.deepEqual(await (await request('missing-surveys')).json(), [])
})
