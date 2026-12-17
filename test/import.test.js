import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGame, selectBatch, listing, BROWSE, collectGame } from '../src/metacritic.js'
import { sqlite } from '../scripts/sqlite.js'
import { claim, start, complete, status, records, getGame } from '../src/store.js'
import { api } from '../src/api.js'
import sample from '../sample/catalog.json' with { type: 'json' }

// Compact Nuxt-compatible fixtures. Include a menu link as a parser trap.
function render(data) {
  const table = []
  function push(x) {
    const i = table.push(null) - 1
    table[i] = Array.isArray(x)
      ? x.map(push)
      : x && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, push(v)]))
        : x
    return i
  }
  push({ data })
  return (
    '<a href="/game/wrong/">Menu</a><script id="__NUXT_DATA__">' + JSON.stringify(table) + '</script>'
  )
}
const page = (parts) =>
  render({
    view: {
      components: Object.entries(parts).map(([componentName, data]) => ({
        meta: { componentName },
        data,
      })),
    },
  })
const list = (slugs) => ({ items: slugs.map((slug) => ({ slug })) })
const ids = (from, count) => Array.from({ length: count }, (_, i) => 'g-' + (from + i))
const user = (slug, score, votes = 10) => ({
  item: { score, reviewCount: votes, url: '/?platform=' + slug },
})
const product = {
  item: {
    slug: 'test',
    title: 'Test',
    platforms: [
      { name: 'Switch 2', slug: 'switch-2', criticScoreSummary: { score: 79 }, isLeadPlatform: true },
      { name: 'PC', slug: 'pc', criticScoreSummary: { score: 77 }, isLeadPlatform: true },
    ],
  },
}
const game = page({
  product,
  'user-score-summary': user('switch-2', 7.5),
  'user-reviews': {
    item: {
      default: [{ quote: 'Good' }, { quote: 'Spoiler', spoiler: true }],
      positive: [{ quote: 'Good' }],
    },
  },
})
test('new day starts at carousel only, not menu or trending links', async () => {
  const source = page({ 'new-releases-carousel': list(ids(1, 20)), trending: list(['noise']) })
  const result = await selectBatch(new Set(), async (path) => {
    assert.equal(path, '/game/')
    return source
  })
  assert.deepEqual(result, ids(1, 20))
})
test('See All scans successive pages, drops overlaps and previously seen slugs', async () => {
  const paths = []
  const result = await selectBatch(new Set(ids(1, 20)), async (path) => {
    paths.push(path)
    return render({ 'browse-game-list': list(path === BROWSE ? ids(1, 25) : ids(20, 25)) })
  })
  assert.deepEqual(result, ids(21, 20))
  assert.deepEqual(paths, [BROWSE, BROWSE + '?page=2'])
})
test('schema drift is an error, not a successful empty run', () => {
  assert.throws(() => listing('<html/>', true))
  assert.throws(() => listing(page({ other: list([]) }), true))
})
test('two lead platforms are independent, reviews are distinct, spoilers excluded', async () => {
  const g = await collectGame('test', async (url) =>
    url.includes('?') ? page({ product, 'user-score-summary': user('pc', 7.7) }) : game,
  )
  assert.deepEqual(
    g.platforms.map((p) => [p.meta, p.user]),
    [
      [79, 7.5],
      [77, 7.7],
    ],
  )
  assert.equal(g.reviews.users.length, 1)
})
test('wrong platform or unreachable endpoint leaves User Score unknown', async () => {
  const g = await collectGame('test', async () => game)
  assert.equal(g.platforms[1].user, null)
  assert.equal(g.platforms[1].checked, false)
})
test('tbd placeholder 0 does not become a rating of zero', () => {
  const g = parseGame(page({ product, 'user-score-summary': user('pc', 0, 1) }), 'test')
  assert.equal(g.platforms[1].user, null)
  assert.equal(g.platforms[1].votes, 1)
})
const now = Date.UTC(2026, 11, 17, 10)
const dbFor = (t) => {
  const db = sqlite(':memory:')
  t.after(() => db.close())
  return db
}
test('a single winner across triggers, lease recovery and fencing stale writer', async (t) => {
  const db = dbFor(t)
  const tries = await Promise.all([start(db, 'manual', now), start(db, 'schedule', now)])
  assert.equal(tries.filter(Boolean).length, 1)
  const a = await claim(db, now)
  assert.equal(await claim(db, now), null)
  const b = await claim(db, now + 160000)
  assert.notEqual(a.key, b.key)
  assert.equal(await complete(db, a, { queue: ['obsolete'] }, now + 160001), false)
  assert.equal(await complete(db, b, { queue: ['fresh'] }, now + 160002), true)
  assert.equal((await claim(db, now + 160003)).slug, 'fresh')
})
test('full run, hourly idempotence, day rollover, upsert and changed score', async (t) => {
  const db = dbFor(t)
  await start(db, 'schedule', now)
  await complete(db, await claim(db, now), { queue: sample.map((g) => g.slug) }, now)
  for (const game of sample) await complete(db, await claim(db, now), { game }, now)
  const m = await status(db, now)
  assert.equal(m.today, 20)
  assert.equal(m.runs[0].status, 'done')
  assert.equal(await start(db, 'schedule', now + 20000), null)
  await start(db, 'manual', now + 30000)
  const batch = await claim(db, now + 30000)
  assert.equal(batch.seen.length, 20)
  await complete(db, batch, { error: 'offline' }, now + 30001)
  const later = now + 86400000
  await start(db, 'schedule', later)
  const job = await claim(db, later)
  assert.deepEqual(job.seen, [])
  const game = structuredClone(sample[0])
  game.platforms[0].meta = 92
  await complete(db, job, { queue: [game.slug] }, later)
  await complete(db, await claim(db, later), { game }, later)
  assert.equal((await records(db)).length, 20)
  assert.equal((await getGame(db, game.slug)).platforms[0].meta, 92)
})
test('one failed detail is not marked as seen and does not block later games', async (t) => {
  const db = dbFor(t)
  await start(db, 'manual', now)
  await complete(db, await claim(db, now), { queue: ['broken', sample[0].slug] }, now)
  await complete(db, await claim(db, now), { error: 'offline' }, now)
  await complete(db, await claim(db, now), { game: sample[0] }, now)
  const s = await status(db, now)
  assert.equal(s.today, 1)
  assert.equal(s.runs[0].failed, 1)
  assert.equal(s.runs[0].status, 'partial')
})
test('private runner rejects a missing secret and public start rejects cross-origin', async (t) => {
  const DB = dbFor(t)
  for (const path of ['internal/start', 'run']) {
    const r = await api(
      new Request('https://test/api/' + path, {
        method: 'POST',
        headers: { Origin: 'https://unrelated.test', 'X-Playpulse': '1' },
      }),
      { DB },
      {},
      [],
    )
    assert.equal(r.status, 403)
  }
  assert.equal((await status(DB)).runs.length, 0)
})

test('manual imports enter the video queue and updates preserve usable analyses', async (t) => {
  const { videoBacklog, putVideo } = await import('../src/store.js')
  const db = dbFor(t)
  const game = structuredClone(sample[0])
  delete game.video
  await start(db, 'manual', now)
  await complete(db, await claim(db, now), { queue: [game.slug] }, now)
  await complete(db, await claim(db, now), { game }, now)
  assert.equal((await videoBacklog(db))[0].slug, game.slug)
  await putVideo(db, game.slug, { state: 'ready', text: 'Сюжет понравился.' })
  await putVideo(db, game.slug, { state: 'limited' })
  assert.equal((await videoBacklog(db)).length, 0)
  assert.equal((await status(db, now)).videos, 1)
})
