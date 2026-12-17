import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validPair, similar, summarize } from '../src/insights.js'
import { select } from '../web/catalog.js'
import { videoSummary } from '../src/video.js'
import sample from '../sample/catalog.json' with { type: 'json' }

test('one negative review can support both a benefit and a drawback', async () => {
  const r = await summarize([{ text: 'Great combat. The story is boring.', score: 2, platform: 'PC' }])
  assert.match(r.pro.text, /сражения/)
  assert.match(r.con.text, /сюжет/)
})
test('reject unknown indexes, invented quotes, URLs and empty datasets', async () => {
  const rows = [{ text: 'The levels are beautiful.' }]
  assert.equal(validPair(['Удачные уровни', 7], rows), false)
  assert.equal(validPair(['Удачные уровни', 0, 'made up'], rows), false)
  assert.equal(validPair(['https://test', 0], rows), false)
  assert.deepEqual(await summarize([]), { count: 0, pro: null, con: null })
})
test('each item has 4 unique, navigable recommendations excluding itself', () => {
  const known = new Set(sample.map((g) => g.slug))
  for (const game of sample) {
    const result = similar(game, sample)
    assert.equal(new Set(result.map((x) => x.slug)).size, 4)
    assert.ok(result.every((x) => x.slug !== game.slug && known.has(x.slug)))
  }
})
test('search ignores punctuation; filter changes which platform score we sort by', () => {
  assert.equal(select(sample, 'warhammer 40000', '', 'new').length, 1)
  for (const key of ['user', 'meta']) {
    const games = select(sample, '', 'pc', key)
    const scores = games.map((g) => g.platforms.find((p) => p.slug === 'pc')[key] ?? -1)
    assert.deepEqual(
      scores,
      [...scores].sort((a, b) => b - a),
    )
  }
})
test('video summaries reject absent timecodes, never infer a verdict from the title', async () => {
  const v = { id: '12345678901', segments: [{ sec: 20, text: 'Hello everyone.' }] }
  assert.equal(
    (await videoSummary(v, {}, { id: v.id, text: 'Это точный вывод', sec: 0 })).state,
    'silent',
  )
  assert.equal((await videoSummary({ ...v, segments: null, reason: 'IpBlocked' }, {})).state, 'limited')
})
test('the offline corpus contains no complete transcripts or raw review arrays', () => {
  assert.equal(sample.length, 20)
  for (const g of sample) {
    assert.ok(!g.reviews && !g.video.segments)
    assert.ok(g.cover?.startsWith('https://www.metacritic.com/'))
    for (const panel of [g.users, g.critics])
      for (const item of [panel.pro, panel.con]) {
        if (item) assert.ok(item.quote.split(/\s+/).length <= 12)
      }
  }
})
