import { preferred, planDetails } from '../src/planner.js'
import { firstQuestion, cachedPlan } from '../src/answer.js'
import answers from '../sample/answers.json' with { type: 'json' }
import { ticket, jira } from '../src/signals.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../sample/catalog.json' with { type: 'json' }
import ai from '../sample/analysis.json' with { type: 'json' }
import vectors from '../sample/vectors.json' with { type: 'json' }
import {
  validAnalysis,
  passages,
  highlights,
  unpack,
  pack,
  cosine,
  excerpts,
} from '../src/intelligence.js'
import { similar } from '../src/insights.js'
import { draft, analyzeEvidence } from '../src/planner.js'
import { evidenceFor, compose, synthesize } from '../src/answer.js'
import { ask } from '../src/research.js'
import { api } from '../src/api.js'
import { sqlite } from '../scripts/sqlite.js'
import { initSample, attachAI, pendingAI, withSurvey, getGame } from '../src/store.js'
const games = sample.map((g) => ({ ...withSurvey(g), ai: ai[g.slug], plans: ai[g.slug].plans }))
const stage = games.find((g) => g.slug === 'stage-tour')
const index = Object.fromEntries(games.map((g) => [g.slug, { index: g.ai.index, updated: g.updated }]))
test('int8 embeddings keep cosine, reject malformed values', () => {
  const v = Array.from({ length: 384 }, (_, i) => Math.sin(i))
  const compressed = pack(v)
  assert.equal(compressed.length, 512)
  assert.ok(cosine(v, unpack(compressed)) > 0.9999)
  assert.equal(unpack('!'.repeat(512)), null)
  assert.equal(unpack('A'.repeat(512)), null)
  assert.throws(() => pack([1, 2]))
})
test('all model selections link back to the correct group and source', () => {
  for (const g of games) {
    assert.ok(validAnalysis(g, g.ai))
    const chosen = highlights(g)
    assert.equal(chosen.length, new Set(chosen.map((d) => d.role)).size)
    for (const doc of chosen)
      assert.ok(
        passages(g).some(
          (d) => d.role === doc.role && d.quote === doc.quote && d.platform === doc.platform,
        ),
      )
  }
  assert.equal(validAnalysis(stage, { ...stage.ai, focus: { users: 0, critics: 2 } }), false)
  assert.equal(validAnalysis(stage, { ...stage.ai, index: [] }), false)
  assert.equal(validAnalysis({ ...stage, description: 'Changed' }, stage.ai), false)
})
test('hybrid retrieval on real saved MiniLM embeddings resolves paraphrases', () => {
  const expected = ['stage-tour', 'professor-layton-and-the-new-world-of-steam', 'stage-tour']
  for (const [i, [q, vector]] of Object.entries(vectors).entries()) {
    const result = ask(games, q, { index, vector })
    assert.equal(result.docs[0]?.game.slug, expected[i])
    assert.ok(result.docs[0].similarity >= 0.4)
  }
})
test('dense retrieval respects platform, role, and revision constraints', () => {
  const vector = Object.values(vectors)[0]
  const rows = ask(games, 'Игроки на PS5', { vector, index }).docs
  assert.ok(rows.length && rows.every((d) => d.role === 'users' && d.platform === 'PlayStation 5'))
  const stale = ask([{ ...stage, updated: 0 }], 'клавиши', { vector, index })
  assert.equal(stale.docs.length, 0)
  assert.deepEqual(ask(games, 'Вылеты на PS5', { vector, index }), ask(games, 'Вылеты на PS5'))
})
test('semantic recommendations preserve fallback and exclude the current game', () => {
  const rec = similar(stage, games)
  assert.equal(rec.length, 4)
  assert.ok(rec.every((r) => r.slug !== stage.slug && Number.isFinite(r.similarity)))
  assert.ok(similar(sample[0], sample).every((r) => r.similarity === null))
})
test('QA hypotheses require evidence, preserve scope and cannot create unsupported scenarios', () => {
  const plan = draft(stage, 'crash', 'PlayStation 5', stage.plans.crash)
  assert.match(plan.steps[0], /PlayStation 5/)
  assert.equal(plan.steps.length, 3)
  assert.equal(draft(stage, 'crash', 'Nintendo Switch 2', 0), null)
  assert.equal(draft(stage, 'crash', '', 42), null)
})
test('multi-step answer cannot invent a citation or metric', async () => {
  const { docs } = ask(games, 'Что пишут о вылетах в Stage Tour?')
  const records = evidenceFor(docs)
  const plan = await synthesize('сбой', records, async () => 0)
  const result = compose(docs, { ...plan, ids: [...plan.ids, 77] })
  assert.equal(result.observations.length, 2)
  for (const o of result.observations) assert.ok(o.text.includes(docs[o.id - 1].quote))
  assert.ok(result.action)
  assert.equal(compose(docs, { ids: [100] }), null)
  await assert.rejects(synthesize('сбой', [], async () => 0))
})
test('empty reviews produce only metadata vectors, never artificial sentiment', async () => {
  const empty = { ...stage, survey: null, critics: { count: 0 }, users: { count: 0 } }
  const saved = await analyzeEvidence(
    empty,
    async () => stage.ai.vector,
    () => assert.fail(),
  )
  assert.equal(validAnalysis(empty, saved), true)
  assert.deepEqual(saved.focus, {})
  assert.deepEqual(saved.plans, {})
})
test('unclassified excerpts are short, contiguous, and exclude external links', () => {
  const text = 'A very unusual world with a long and winding river and two lively villages'
  const ex = excerpts([{ text, platform: 'PC' }, { text: 'Visit https://example.com now!' }])
  assert.equal(ex.length, 1)
  assert.ok(text.includes(ex[0].quote) && ex[0].quote.split(' ').length <= 12)
})
test('appending model results is protected, atomic, idempotent and revision checked', async (t) => {
  const DB = sqlite(':memory:')
  t.after(() => DB.close())
  const g = sample.find((g) => g.slug === stage.slug)
  await initSample(DB, [g])
  const data = { slug: g.slug, updated: g.updated, ai: stage.ai }
  const response = await api(
    new Request('https://site.local/api/internal/attach-ai', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
    { DB, PLAYPULSE_KEY: 'secret' },
    {},
    [],
  )
  assert.equal(response.status, 403)
  assert.equal((await pendingAI(DB)).length, 1)
  assert.equal(await attachAI(DB, { ...data, updated: g.updated - 1 }), false)
  assert.equal(await attachAI(DB, data), true)
  assert.equal(await attachAI(DB, data), false)
  assert.equal((await pendingAI(DB)).length, 0)
  assert.deepEqual(await getGame(DB, g.slug), { ...g, ai: stage.ai })
})
test('normal catalog responses never ship the vector index', async (t) => {
  const DB = sqlite(':memory:')
  t.after(() => DB.close())
  const get = async (path) =>
    (await api(new Request('https://site.local/api/' + path), { DB }, {}, sample)).json()
  for (const path of ['games', 'games/stage-tour', 'research']) {
    const record = await get(path)
    assert.ok(!JSON.stringify(record).includes(stage.ai.vector))
    if (path === 'games/stage-tour') assert.equal(record.highlights.length, 2)
  }
  assert.equal((await get('index'))[stage.slug].index.length, stage.ai.index.length)
})

test('explicit test conditions cannot silently become unrelated experiments', () => {
  const condition = 'После сворачивания и возврата в игру'
  const id = preferred('crash', condition)
  assert.equal(id, 2)
  const plan = draft(stage, 'crash', 'PlayStation 5', id, condition)
  assert.ok(plan.steps[0].includes(condition))
  assert.match(plan.steps[1], /возврата/)
  assert.equal(preferred('crash', 'После долгой игры и сворачивания'), null)
})
test('precomputed plans are only shown for the identical ordered source set', () => {
  const { docs } = ask(games, firstQuestion)
  const plan = cachedPlan(answers, firstQuestion, docs)
  assert.ok(plan)
  assert.equal(cachedPlan(answers, firstQuestion, [...docs].reverse()), null)
  assert.equal(cachedPlan(answers, firstQuestion + '!', docs), null)
  assert.equal(
    cachedPlan(answers, firstQuestion, [{ ...docs[0], quote: 'changed' }, ...docs.slice(1)]),
    null,
  )
  for (const [query, vector] of Object.entries(vectors)) {
    const r = ask(games, query, { vector, index })
    assert.ok(cachedPlan(answers, query, r.docs))
  }
})

test('the exported Jira issue preserves source, quoted user condition and chosen steps', () => {
  const issue = ticket(stage, 'crash', 'PlayStation 5')
  const plan = draft(stage, 'crash', 'PlayStation 5', 2, 'Свернуть "игру", вернуться')
  const details = planDetails(issue.details, 'crash', plan, 'Условия QA')
  const csv = jira({ ...issue, details })
  assert.ok(csv.includes('Свернуть ""игру"", вернуться'))
  assert.ok(csv.includes(plan.steps[1]))
  assert.ok(csv.includes('https://www.metacritic.com/game/stage-tour/'))
  assert.ok(csv.includes('crashes to dashboard'))
  assert.ok(!csv.includes('Xbox Series X'))
})
