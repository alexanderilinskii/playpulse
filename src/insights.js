import { excerpts, unpack, cosine } from './intelligence.js'
import { clauses, detect, excerpt, scan } from './signals.js'
// The public record contains a short citation, never a copy of the corpus.
export function evidence(text) {
  return text.trim().split(/\s+/).slice(0, 10).join(' ')
}
const topics = [
  [/puzzl|riddle|загад|головолом/i, 'головоломки'],
  [/combat|battl|fight|бо[её]в|сражен/i, 'сражения'],
  [/music|soundtrack|музык/i, 'музыку'],
  [/story|narrative|plot|сюжет/i, 'сюжет'],
  [/level(?!-5)\b|level design|дизайн уров|уровн/i, 'дизайн уровней'],
  [/graphic|visual|art style|график/i, 'визуальный стиль'],
  [/character|персонаж/i, 'персонажей'],
  [/control|управлен/i, 'управление'],
  [/atmospher|атмосфер/i, 'атмосферу'],
  [/explor|исследован/i, 'исследование мира'],
  [/campaign|кампани/i, 'кампанию'],
  [/gameplay|геймплей/i, 'игровую механику'],
  [/game performance|frame rate|\d+\s*fps|fps (?:drops|dips|issues)|оптимизац/i, 'производительность'],
  [/price|цен[ау]/i, 'цену'],
]
const positive =
  /\bi (?:really )?like\b|\bgood\b|great|gorgeous|beautiful|clever|enjoy|excellent|love|fantastic|amazing|charming|delight|brilliant|satisfying|wonderful|\bfun\b|отличн|нравится|прекрасн|хорош|красив/i
const negative =
  /hate|boring|repetitiv|terrible|bad\b|poor|weak|disappoint|frustrat|awful|annoy|lack|clunky|shallow|tedious|плох|скуч|слаб|разочар|однообраз/i
const faults = {
  crash: 'Есть сообщения о вылетах.',
  progress: 'Возникают проблемы с прогрессом.',
  performance: 'Частота кадров нестабильна.',
  controls: 'Есть проблемы с управлением.',
  network: 'Возникают сбои соединения.',
  bugs: 'Встречаются технические ошибки.',
}
export function extract(rows) {
  const groups = { pro: new Map(), con: new Map() }
  rows.forEach(({ text }, i) => {
    const used = new Set()
    function add(kind, line, quote) {
      if (used.has(line)) return
      used.add(line)
      const votes = groups[kind].get(line) || []
      groups[kind].set(line, [...votes, [i, quote]])
    }
    for (const [topic, quote] of detect(text)) add('con', faults[topic], quote)
    for (const clause of clauses(text)) {
      if (
        /no (bugs|crashes|issues)|not (?:a |that )?(bad|good|great|fun)|без баг|(?:don't|didn't|do not|did not|never|don’t|didn’t|не)\s+(?:really\s+)?(?:enjoy|love|like|нрав|понрав)/i.test(
          clause,
        )
      ) {
        const match = topics.find(([pattern]) => pattern.test(clause))
        if (
          match &&
          /(?:don't|didn't|do not|did not|never|don’t|didn’t|не)\s+(?:really\s+)?(?:enjoy|love|like|нрав|понрав)/i.test(
            clause,
          )
        ) {
          const quote = excerpt(clause, clause.search(match[0]), 12)
          if (
            /(?:don't|didn't|do not|did not|never|don’t|didn’t|не)\s+(?:really\s+)?(?:enjoy|love|like|нрав|понрав)/i.test(
              quote,
            )
          )
            add('con', 'Критикуют ' + match[1] + '.', quote)
        }
        continue
      }
      const pos = positive.test(clause)
      const neg = negative.test(clause)
      if (pos === neg || /\b(?:not|no|never|without)\b|(?:^|\s)не\s/i.test(clause)) continue
      const kind = neg ? 'con' : 'pro'
      const match = topics
        .map(([re, topic]) => [re.exec(clause), topic])
        .filter(([m]) => m)
        .sort(
          ([a], [b]) =>
            Math.abs(a.index - clause.search(pos ? positive : negative)) -
            Math.abs(b.index - clause.search(pos ? positive : negative)),
        )[0]
      if (!match) continue
      const pivot = clause.search(pos ? positive : negative)
      const between = clause.slice(Math.min(pivot, match[0].index), Math.max(pivot, match[0].index))
      if (
        between.length > 44 ||
        /[,;:]/.test(between) ||
        /could have been|would have been|wish |if you enjoy|хотелось бы/i.test(clause)
      )
        continue
      const quote = excerpt(clause, Math.floor((match[0].index + pivot) / 2), 12)
      if (!(pos ? positive : negative).test(quote) || !quote.includes(match[0][0])) continue
      add(kind, (kind === 'pro' ? 'Хвалят ' : 'Критикуют ') + match[1] + '.', quote)
    }
  })
  return Object.fromEntries(
    Object.entries(groups).map(([kind, map]) => {
      const best = [...map].sort((a, b) => b[1].length - a[1].length)[0]
      return [kind, best ? [best[0], ...best[1][0]] : null]
    }),
  )
}

export function validPair(value, rows) {
  return (
    Array.isArray(value) &&
    [2, 3].includes(value.length) &&
    typeof value[0] === 'string' &&
    value[0].length >= 5 &&
    value[0].length <= 200 &&
    !/https?:|[<>]/i.test(value[0]) &&
    Number.isInteger(value[1]) &&
    !!rows[value[1]] &&
    (value.length === 2 ||
      (typeof value[2] === 'string' &&
        value[2].trim().length >= 3 &&
        value[2].split(/\s+/).length <= 12 &&
        rows[value[1]].text.includes(value[2])))
  )
}

export async function summarize(rows, env = {}, prepared) {
  const fallback = extract(rows)
  const notes = prepared,
    method = 'reference'
  const result = { count: rows.length }
  for (const key of ['pro', 'con']) {
    const confirmed = notes?.[key]?.length === 3 && validPair(notes[key], rows)
    const pair = confirmed ? notes[key] : fallback[key]
    if (!pair) {
      result[key] = null
      continue
    }
    const row = rows[pair[1]]
    result[key] = {
      text: pair[0],
      quote: pair[2] || evidence(row.text),
      platform: row.platform,
      score: row.score,
      method: confirmed ? method : 'local',
    }
  }
  return result
}

export async function analyze(game, env, prepared) {
  const { reviews, ...record } = game
  record.survey = scan(reviews)
  for (const role of ['critics', 'users']) {
    const row = (record[role] = await summarize(reviews[role], env, prepared?.[role]))
    if (row.count && !row.pro && !row.con) row.excerpts = excerpts(reviews[role])
  }
  return record
}

const words = (text) =>
  new Set(
    text
      .toLowerCase()
      .match(/[\p{L}\d]{4,}/gu)
      ?.filter((s) => !common.has(s)) || [],
  )
const common = new Set(
  'this that with your have will from game most world their there through into where play every more about what each first players they them only when take while which than over make must here time find full other games also just ever once after story yourself become'.split(
    ' ',
  ),
)
function features(g) {
  return [
    new Set(g.series),
    new Set(g.developers),
    new Set(g.genres),
    words(g.genres.join(' ')),
    words(g.title + ' ' + g.description),
    new Set(g.platforms.map((p) => p.name)),
  ]
}
export function similar(game, catalogue, n = 4) {
  const ref = features(game)
  const vector = unpack(game.ai?.vector)
  return catalogue
    .filter((g) => g.slug !== game.slug)
    .map((g) => {
      const f = features(g)
      const match = f.map((set, k) => [...set].filter((item) => ref[k].has(item)))
      const metadata = match.reduce(
        (s, items, k) =>
          s +
          ([10, 6, 5, 2, 3, 0.35][k] * items.length) / Math.sqrt(Math.max(1, ref[k].size * f[k].size)),
        0,
      )
      const other = unpack(g.ai?.vector)
      const similarity = vector && other ? cosine(vector, other) : null
      const score = metadata + Math.max(0, (similarity ?? 0) - 0.18) * 12
      const reason =
        match[0][0] ||
        match[1][0] ||
        match[2][0] ||
        (match[3][0] ? match[3][0][0].toUpperCase() + match[3][0].slice(1) : null) ||
        (similarity >= 0.4
          ? 'Близкое описание'
          : match[4].length
            ? 'Общие темы'
            : match[5][0] || 'Другой релиз')
      return { slug: g.slug, reason, score, similarity }
    })
    .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug))
    .slice(0, n)
}
