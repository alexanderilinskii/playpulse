export const ORIGIN = 'https://www.metacritic.com'
export const BROWSE = '/browse/game/all/all/all-time/new/'
export const slugOK = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,170}$/.test(s)
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Nuxt SSR uses a flat table of references. Read data only, never execute page scripts.
export function payload(html) {
  const source = html.match(/<script\b[^>]*\bid=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)
  if (!source) throw Error('Metacritic: отсутствуют данные Nuxt')
  const table = JSON.parse(source[1])
  if (!Array.isArray(table)) throw Error('Metacritic: изменилась структура данных')
  const memo = new Map()
  function read(i, level = 0) {
    if (!Number.isInteger(i) || i < 0 || level > 80) return null
    if (memo.has(i)) return memo.get(i)
    const value = table[i]
    if (!value || typeof value !== 'object') return value
    const array = Array.isArray(value)
    if (array && typeof value[0] === 'string') return read(value[1], level + 1)
    const result = array ? [] : Object.create(null)
    memo.set(i, result)
    for (const key of Object.keys(value)) result[key] = read(value[key], level + 1)
    return result
  }
  return read(0)?.data || {}
}

function components(data) {
  return Object.fromEntries(
    Object.values(data)
      .flatMap((p) => p?.components || [])
      .filter((x) => x?.meta?.componentName)
      .map((x) => [x.meta.componentName, x.data]),
  )
}

export function listing(html, first) {
  const data = payload(html)
  const items = first
    ? components(data)['new-releases-carousel']?.items
    : Object.entries(data).find(([key]) => key.startsWith('browse-game-'))?.[1]?.items
  if (!Array.isArray(items)) throw Error('Metacritic: не найден список игр')
  const ids = [...new Set(items.map((g) => g?.slug).filter(slugOK))]
  if (!ids.length && (first || items.length)) throw Error('Metacritic: пустая выборка')
  return ids
}

export async function selectBatch(seen, load, limit = 20) {
  const ids = new Set()
  const append = (items) => {
    for (const slug of items) if (!seen.has(slug) && ids.size < limit) ids.add(slug)
  }
  // A fresh scan tolerates releases inserted ahead of yesterday's offset and page overlaps.
  if (!seen.size) append(listing(await load('/game/'), true))
  const previous = new Set()
  for (let page = 1; ids.size < limit && page <= 40; page++) {
    const rows = listing(await load(BROWSE + (page > 1 ? '?page=' + page : '')), false)
    const signature = rows.join(',')
    if (!rows.length || previous.has(signature)) break
    previous.add(signature)
    append(rows)
  }
  if (!ids.size) throw Error('В доступной выдаче нет новых игр')
  return [...ids]
}

function reviews(block) {
  const result = new Map()
  for (const review of [...(block?.items || []), ...Object.values(block?.item || {}).flat()]) {
    const text = review?.quote?.replace(/\s+/g, ' ').trim()
    if (!text || review.spoiler || result.has(text)) continue
    result.set(text, { text: text.slice(0, 1600), score: review.score, platform: review.platform || '' })
  }
  return [...result.values()].slice(0, 30)
}

const score = (s, max) => (Number.isFinite(s) && s >= 0 && s <= max ? s : null)
function userScore(item, p) {
  if (!item) return undefined
  const name = new URL(item.url || '', ORIGIN).searchParams.get('platform')
  if (name ? name !== p.slug : !p.id || String(p.id) !== String(item.id)) return undefined
  p.votes = item.reviewCount ?? null
  if (item.score === 0 && (!item.sentiment || item.sentiment === 'tbd')) return null
  return score(item.score, 10)
}

export function parseGame(html, slug) {
  const parts = components(payload(html))
  const g = parts.product?.item
  if (!g?.title || g.slug !== slug || !slugOK(slug)) throw Error('Metacritic: неверная карточка ' + slug)
  const image = (type) => {
    const path = g.images?.find((i) => i.typeName === type)?.bucketPath
    return /^\/provider\/[\w./-]+$/.test(path) ? ORIGIN + '/a/img/catalog' + path : null
  }
  const main = image('mainImage')
  const poster = g.video?.posterImages?.find((i) => i.width >= 1200)?.url
  const platforms = (g.platforms || [])
    .filter((p) => slugOK(p.slug))
    .map((p) => {
      const row = {
        id: p.relatedGameId,
        name: p.name,
        slug: p.slug,
        lead: !!p.isLeadPlatform,
        meta: score(p.criticScoreSummary?.score, 100),
        user: null,
      }
      const u = userScore(parts['user-score-summary']?.item, row)
      row.user = u ?? null
      row.checked = u !== undefined
      return row
    })
  return {
    slug,
    title: g.title,
    released: g.releaseDate,
    description: g.description?.trim() || '',
    cover: image('cardImage') || main,
    art: main || (/^https:\/\/assets-jpcust\.jwpsrv\.com\//.test(poster) ? poster : null),
    trailer: /^https:\/\/cdn\.jwplayer\.com\/players\//.test(g.video?.embedUrl)
      ? g.video.embedUrl
      : null,
    developers: [
      ...new Set(
        (g.production?.companies || []).filter((c) => c.typeName === 'Developer').map((c) => c.name),
      ),
    ],
    genres: (g.genres || []).map((x) => x.name),
    series: (g.gameTaxonomy?.franchises || []).map((x) => x.name),
    platforms,
    reviews: { critics: reviews(parts['critic-reviews']), users: reviews(parts['user-reviews']) },
  }
}

export async function collectGame(slug, load) {
  if (!slugOK(slug)) throw Error('Неверный идентификатор игры')
  const path = '/game/' + slug + '/'
  const game = parseGame(await load(path), slug)
  for (const platform of game.platforms.filter((p) => !p.checked)) {
    try {
      const html = await load(path + 'user-reviews/?platform=' + platform.slug)
      const blocks = components(payload(html))
      const value = userScore(blocks['user-score-summary']?.item, platform)
      if (value === undefined || blocks.product?.item?.slug !== slug) continue
      platform.user = value
      platform.checked = true
      const more = reviews(blocks['user-reviews']).filter(
        (x) => !x.platform || x.platform === platform.name,
      )
      const known = new Set(game.reviews.users.map((x) => x.text))
      game.reviews.users.push(...more.filter((x) => !known.has(x.text)).slice(0, 5))
    } catch {
      /* A missing secondary platform must not discard the game or become a zero. */
    }
  }
  return game
}

export function createLoader(interval = 600) {
  let next = 0
  return async function load(path) {
    if (!/^\/(?:game|browse\/game)\//.test(path)) throw Error('Недопустимый путь')
    for (let i = 0; i < 3; i++) {
      const start = Math.max(Date.now(), next)
      next = start + interval
      await pause(Math.max(0, start - Date.now()))
      try {
        const r = await fetch(ORIGIN + path, {
          signal: AbortSignal.timeout(16000),
          redirect: 'manual',
          headers: {
            Accept: 'text/html',
            'User-Agent': 'Playpulse/1.0 (+https://github.com/alexanderilinskii/playpulse)',
          },
        })
        if (r.ok) return await r.text()
        if ([301, 302, 307, 308].includes(r.status)) {
          const url = new URL(r.headers.get('location'), ORIGIN)
          if (url.origin === ORIGIN && /^\/(game|browse\/game)\//.test(url.pathname)) {
            path = url.pathname + url.search
            if (i < 2) continue
          }
        }
        const error = Error('Metacritic HTTP ' + r.status)
        error.stop = r.status < 500 && r.status !== 429
        if (r.status === 429) {
          const delay = Number(r.headers.get('Retry-After') || 10)
          if (delay > 30 || !Number.isFinite(delay)) error.stop = true
          else next = Date.now() + 1000 * delay
        }
        throw error
      } catch (err) {
        if (err.stop || i === 2) throw err
        await pause(1000 * 2 ** i)
      }
    }
  }
}
