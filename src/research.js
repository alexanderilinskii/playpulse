import { passages, unpack, cosine } from './intelligence.js'
import { report, topics } from './signals.js'

const roles = ['users', 'critics']
const normalize = (text) =>
  text
    .toLocaleLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
const tokens = (text) =>
  normalize(text)
    .split(' ')
    .filter((w) => w.length > 2)
    .map((w) => w.replace(/(?:иями|ого|ами|ая|ют|ов|ах|ая|ие|ах|ой|ую|ом|ам|ые|ing|ed)$/, ''))
const phrases = {
  crash: /вылет|краш|crash|закрыва/,
  progress: /прогресс|сохранен|софтлок|сломал[аои]сь сохран|save game/,
  controls: /управлен|кноп|геймпад|ввод|controls?|input lag/,
  performance:
    /производительност|оптимизац|просадк|фриз|тормоз|кадро|частот|fps|фпс|performance|stutter/,
  network: /соединен|сервера|серверы|сетев|дисконнект|network|disconnect/,
  bugs: /баг|глюк|bugs?/,
}
const systems = [
  [/ps ?5|пс ?5|playstation 5/, 'PlayStation 5'],
  [/ps ?4|playstation 4/, 'PlayStation 4'],
  [/switch 2|свитч 2/, 'Nintendo Switch 2'],
  [/switch|свитч/, 'Nintendo Switch'],
  [/xbox|иксбокс/, 'Xbox Series X'],
  [/(?:^| )(?:pc|пк)(?: |$)/, 'PC'],
]
export const questions = [
  'Где чаще упоминают вылеты?',
  'На что жалуются игроки на PS5?',
  'Где критики выше оценили игру, чем игроки?',
  'Что хвалят в RPG?',
  'Что учесть при разработке игры?',
]
export function issues(games, platform = '', role = '') {
  return games
    .flatMap((game) =>
      Object.keys(topics).map((topic) => ({
        game,
        topic,
        ...report(game.survey, topic, platform, role),
      })),
    )
    .filter((x) => x.hits)
    .sort(
      (a, b) => b.priority - a.priority || b.hits - a.hits || a.game.title.localeCompare(b.game.title),
    )
}

export function gap(game, platform = '') {
  return game.platforms
    .filter((p) => (!platform || p.name === platform) && p.meta != null && p.user != null && !p.stale)
    .map((p) => ({ p, d: p.meta - Math.round(p.user * 10) }))
    .sort((a, b) => b.d - a.d)[0]
}

function bm25(docs, query) {
  const q = [...new Set(tokens(query))]
  const index = docs.map((d) =>
    tokens([d.game.title, d.text, d.quote, d.game.genres.join(' ')].join(' ')),
  )
  const avg = index.reduce((s, a) => s + a.length, 0) / index.length || 1
  const idf = q.map((w) =>
    Math.log((index.length + 1) / (index.filter((ws) => ws.includes(w)).length + 0.5)),
  )
  return docs
    .map((doc, i) => {
      const ws = index[i]
      const rank = q.reduce((sum, w, j) => {
        const n = ws.filter((t) => t === w).length
        return sum + (idf[j] * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * ws.length) / avg))
      }, 0)
      return { ...doc, rank }
    })
    .sort((a, b) => b.rank - a.rank)
}

// Reciprocal-rank fusion keeps incomparable model and BM25 scores separate.
// Enforce the original platform/role constraints before either ranking.
export function hybrid(docs, q, vector) {
  const query = unpack(vector)
  if (!query) return bm25(docs, q)
  const ranked = bm25(docs, q)
  const semantic = ranked
    .filter((d) => d.embedding)
    .map((d) => {
      d.similarity = cosine(query, unpack(d.embedding))
      return d
    })
    .sort((a, b) => b.similarity - a.similarity)
  const floor = Math.max(0.4, (semantic[0]?.similarity || 0) - 0.06)
  const order = new Map(semantic.filter((d) => d.similarity >= floor).map((d, i) => [d, i]))
  return ranked
    .map((d, i) => ({
      ...d,
      fusion: (d.rank > 0 ? 1 / (10 + i) : 0) + (order.has(d) ? 1.4 / (10 + order.get(d)) : 0),
    }))
    .filter(
      (d) =>
        d.fusion > 0 &&
        (d.similarity == null || d.similarity >= floor || (d.similarity >= 0.33 && d.rank >= 5)),
    )
    .sort((a, b) => b.fusion - a.fusion)
}

export function ask(games, input, search = null) {
  const q = normalize(input).slice(0, 240)
  const topic = Object.keys(phrases).find((k) => phrases[k].test(q))
  const platform = systems.find(([re]) => re.test(q))?.[1] || ''
  const role = /игрок|пользовател|users?/.test(q)
    ? 'users'
    : /критик|пресс|critics?/.test(q)
      ? 'critics'
      : ''
  const genre = /rpg|рпг|ролев/.test(q)
    ? /rpg|role.playing/i
    : /стратег/.test(q)
      ? /strategy/i
      : /платформер/.test(q)
        ? /platform/i
        : null
  const exact = games
    .filter((g) => (' ' + q + ' ').includes(' ' + normalize(g.title) + ' '))
    .sort((a, b) => b.title.length - a.title.length)[0]
  const group = games.filter(
    (g) =>
      (!exact || g === exact) &&
      (!platform || g.platforms.some((p) => p.name === platform)) &&
      (!genre || genre.test(g.genres.join(' '))),
  )
  const scope = [exact?.title, platform, genre && 'по жанру'].filter(Boolean).join(' · ')
  const empty = {
    summary: 'В выбранных данных нет подходящего подтверждения. Уточните игру, платформу или тему.',
    docs: [],
    scope,
  }
  if (!q || !group.length) return empty
  if (
    /разрыв|расход|расхожд|разниц|выше оцен|хвалят критики|критики хвалят|gap|disagree|ненавид/.test(q)
  ) {
    const docs = group
      .map((game) => ({ game, ...gap(game, platform) }))
      .filter((v) => v.d > 0)
      .sort((a, b) => b.d - a.d)
      .slice(0, 5)
      .map(({ game, d, p }) => ({
        game,
        platform: p.name,
        text: 'Metascore ' + p.meta + '/100 · User Score ' + p.user + '/10 · разница ' + d + ' п.',
        ratings: true,
      }))
    return docs.length
      ? {
          scope,
          summary:
            'Наибольший разрыв в пользу критиков у ' +
            docs[0].game.title +
            '. Для каждой игры беру максимальную разницу на одной платформе, умножая User Score на 10.',
          docs,
        }
      : empty
  }
  const advise = /учесть|разработк|геймдизайн|улучшить|рекомендац|проверить/.test(q)
  const positive =
    /хвал|нрав|достоинств|плюс|любят|лучшая механик|like|praise/.test(q) && !/не нрав/.test(q)
  if (!positive && (topic || advise || /жалу|жалоб|проблем|сбо|ошибк|complaint/.test(q))) {
    const list = issues(group, platform, role)
      .filter((x) => !topic || x.topic === topic)
      .sort((a, b) => b.hits - a.hits)
    if (!list.length) return empty
    const sums = new Map()
    for (const item of list) sums.set(item.topic, (sums.get(item.topic) || 0) + item.hits)
    const top = [...sums].sort((a, b) => b[1] - a[1])[0]
    const totals = group
      .flatMap((g) => g.survey?.counts || [])
      .filter((c) => (!platform || c.platform === platform) && (!role || role === c.role))
      .reduce((s, c) => s + c.total, 0)
    if (exact && topic) {
      const item = list[0]
      const summary =
        topics[topic][0] +
        ' · ' +
        item.hits +
        ' из ' +
        item.total +
        ' текстов. ' +
        (role
          ? ''
          : 'Отзывы игроков — ' +
            item.users.hits +
            ' из ' +
            item.users.total +
            '. Рецензии критиков — ' +
            item.critics.hits +
            ' из ' +
            item.critics.total +
            '.')
      const docs = item.groups
        .flatMap((g) =>
          g.examples.map((e) => ({
            game: exact,
            platform: g.platform,
            role: g.role,
            quote: e.quote,
            score: e.score,
            topic,
            filter: g.platform,
            text: topics[topic][0] + ' · ' + g.platform,
          })),
        )
        .slice(0, 8)
      return { summary, docs, scope }
    }
    const docs = list
      .sort((a, b) => sums.get(b.topic) - sums.get(a.topic))
      .slice(0, 6)
      .map((x) => {
        const first = x.groups.reduce((a, b) => (a.hits > b.hits ? a : b))
        return {
          game: x.game,
          platform: first.platform,
          role: first.role,
          quote: first.examples[0].quote,
          topic: x.topic,
          filter: platform,
          text:
            topics[x.topic][0] +
            ' · ' +
            x.hits +
            ' из ' +
            x.total +
            ' текстов в выборке игры' +
            (advise ? '. ' + topics[x.topic][2] : ''),
        }
      })
    return {
      scope,
      summary: topic
        ? topics[topic][0] +
          ' · ' +
          top[1] +
          ' из ' +
          totals +
          ' текстов. Больше всего упоминаний в выборке ' +
          list[0].game.title +
          ' (' +
          list[0].hits +
          ').'
        : (advise ? 'Сначала стоит проверить тему «' : 'Чаще всего встречается тема «') +
          topics[top[0]][0] +
          '». Упоминания в ' +
          top[1] +
          ' из ' +
          totals +
          ' текстов с разметкой. Это частота упоминаний в выборке отзывов.',
      docs,
    }
  }
  const negative = /не нрав|ругают|минус|недостат|dislike/.test(q)
  const video = /видео|летспле|блогер|ютуб|youtube/.test(q)
  const docs = []
  for (const game of group) {
    if (video) {
      if (game.video?.text && !platform) docs.push({ game, text: game.video.text, video: game.video })
      continue
    }
    if (search) {
      const stored = search.index?.[game.slug]
      const index = stored?.updated === game.updated ? stored?.index : null
      for (const [i, d] of passages(game).entries()) {
        if (
          (role && role !== d.role) ||
          (platform && platform !== d.platform) ||
          (positive && d.kind !== 'pro') ||
          (negative && d.kind !== 'con')
        )
          continue
        docs.push({ ...d, game, embedding: index?.[i] })
      }
      continue
    }
    for (const who of role ? [role] : roles) {
      for (const kind of positive ? ['pro'] : negative ? ['con'] : ['pro', 'con']) {
        const item = game[who][kind]
        if (item && (!platform || platform === item.platform)) docs.push({ ...item, role: who, game })
      }
    }
  }
  const ranked = search && !video ? hybrid(docs, q, search.vector) : bm25(docs, q)
  const results = ranked
    .filter((d) => d.fusion > 0 || d.rank > 0 || exact || positive || negative || video)
    .slice(0, 5)
  if (!results.length) return empty
  const best = results[0]
  return {
    scope,
    summary:
      best.game.title +
      ' · ' +
      best.text +
      ' ' +
      (results.length > 1 ? 'Ниже ещё примеры с источниками.' : ''),
    docs: results,
  }
}
