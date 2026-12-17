import { topics, clauses } from './signals.js'

export const version = 1
export const roles = ['critics', 'users']
export const embedding = {
  id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2',
  revision: '2c4055b12046f11709e9df2c122e59ffbdc2f900',
}
export const language = {
  id: 'onnx-community/Qwen3-0.6B-ONNX',
  revision: '79346d370dfae34801d26993fda9ae2372900fd0',
}
export const examples = [
  'Где нельзя поменять назначение клавиш?',
  'Слишком много загадок мешают изучать локации',
  'Когда можно открыть весь саундтрек?',
]

// Store only short contiguous spans when neither polarity could be established.
export function excerpts(rows) {
  return rows
    .flatMap(({ text, platform, score }) => {
      const line = clauses(text).find((s) => s.length >= 24 && !/https?:|www\.|@/i.test(s))
      if (!line) return []
      const quote = line.split(/\s+/).slice(0, 12).join(' ').slice(0, 155)
      if (!text.includes(quote) || !/\p{L}/u.test(quote)) return []
      return [{ quote, platform, score }]
    })
    .slice(0, 4)
}

export function passages(game) {
  const docs = []
  for (const role of roles) {
    for (const kind of ['pro', 'con']) {
      const item = game[role]?.[kind]
      if (item?.quote) docs.push({ ...item, role, kind })
    }
    for (const item of game[role]?.excerpts || [])
      docs.push({ ...item, role, kind: 'quote', text: 'Фрагмент отзыва' })
  }
  for (const group of game.survey?.groups || []) {
    const { role, platform, topic } = group
    for (const item of group.examples.slice(0, 2)) {
      if (
        !item.quote ||
        docs.some((d) => d.role === role && d.platform === platform && d.quote === item.quote)
      )
        continue
      docs.push({
        ...item,
        role,
        platform,
        topic,
        filter: platform,
        text: topics[topic][0] + ' · ' + group.hits + ' упом. на ' + platform,
        kind: 'con',
      })
    }
  }
  return docs.slice(0, 24)
}
export function gameText(g) {
  return [g.genres.join(', '), g.description?.slice(0, 540) || g.title].join('. ')
}
export function passageText(d) {
  return (d.kind === 'quote' ? '' : d.text.split(' · ')[0] + ' ') + d.quote
}
export function signature(game) {
  // Detect any change to the ordered evidence before reusing a bundled snapshot.
  let h = 2166136261
  const s = JSON.stringify([
    gameText(game),
    ...roles.map((r) => game[r]?.count),
    passages(game).map((d) => [d.text, d.quote, d.platform, d.role, d.score]),
  ])
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
export function pack(list) {
  const scale = 127 / Math.max(...Array.from(list, Math.abs))
  if (list.length !== 384 || !Number.isFinite(scale)) throw Error('Invalid embedding')
  return btoa(String.fromCharCode(...Uint8Array.from(list, (n) => Math.round(n * scale))))
}
export function unpack(value) {
  if (typeof value !== 'string' || value.length !== 512 || !/^[A-Za-z0-9+/]+$/.test(value)) return null
  const bytes = Int8Array.from(atob(value), (c) => c.charCodeAt(0))
  return bytes.some((n) => n) ? bytes : null
}
export function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0
  let dot = 0,
    left = 0,
    right = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    left += a[i] ** 2
    right += b[i] ** 2
  }
  return dot / Math.sqrt(left * right) || 0
}
export function highlights(game) {
  const docs = passages(game)
  return roles.map((r) => docs[game.ai?.focus?.[r]]).filter(Boolean)
}
export function validAnalysis(g, a) {
  const docs = passages(g)
  if (
    a?.version !== version ||
    a.signature !== signature(g) ||
    !unpack(a.vector) ||
    !Array.isArray(a.index) ||
    a.index.length !== docs.length ||
    !a.index.every(unpack) ||
    !a.focus ||
    !a.plans
  )
    return false
  if (
    !roles.every((r) =>
      docs.some((d) => d.role === r)
        ? Number.isInteger(a.focus[r]) && docs[a.focus[r]]?.role === r
        : a.focus[r] === undefined,
    )
  )
    return false
  return Object.entries(a.plans).every(
    ([topic, id]) => Object.hasOwn(topics, topic) && Number.isInteger(id) && id >= 0 && id < 3,
  )
}
