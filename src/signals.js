export const topics = {
  crash: [
    'Вылеты',
    'Проверить аварийные завершения',
    'Повторить длинную сессию, смену сцены и загрузку. Сохранить стек ошибки и время сбоя.',
    'Число аварийных завершений на 1 000 сессий',
  ],
  progress: [
    'Потеря прогресса',
    'Проверить сохранения и блокировку прохождения',
    'Сравнить состояние до контрольной точки и после перезапуска. Проверить альтернативный порядок действий.',
    'Доля успешных восстановлений сохранения',
  ],
  performance: [
    'Производительность',
    'Проверить просадки частоты кадров',
    'Снять время кадра в одинаковой сцене на двух сборках с одинаковыми настройками.',
    '99-й перцентиль времени кадра',
  ],
  controls: [
    'Управление',
    'Проверить реакцию на ввод',
    'Сравнить ввод на стандартных и изменённых настройках. Записать устройство и потерянные нажатия.',
    'Доля пропущенных событий ввода',
  ],
  network: [
    'Соединение',
    'Проверить стабильность соединения',
    'Сопоставить логи клиента и сервера во время подбора матча и переподключения.',
    'Обрывы соединения на 1 000 сетевых сессий',
  ],
  bugs: [
    'Другие ошибки',
    'Воспроизвести ошибки из отзывов',
    'Уточнить сцену, сборку и последовательность действий у автора. Повторить с записью экрана.',
    'Доля сессий с подтверждённой ошибкой',
  ],
}
const patterns = {
  crash:
    /\b(?:crash(?:es|ed|ing)?|force[- ]close[ds]?|closed unexpectedly|quits? to (?:the )?desktop|kicked me to the dashboard)\b|вылет(?:а[еюл]|ел|ов|ы|ы?[\s.,!]|$)|краш(?:ит|и|ну|ей)|аварийн\p{L}* завер|закрыва\p{L}* сам/iu,
  progress:
    /soft[- ]?lock|progress[- ]break|(?:save|progress|checkpoint).{0,22}(?:corrupt|gone|lost|delet|disappear|wip)|(?:lost|losing|wip\w*|delet\w*|eras\w*|corrupt\w*).{0,24}(?:save|progress)|(?:unable|impossible) to (?:progress|continue)|can(?:not|['’]t) (?:progress|continue|save)|blocked there|(?:пропа|исчез|сброс|потер|удал|слет|повреж|ст[её]р).{0,22}(?:сейв|сохранен|прогресс)|(?:сейв|сохранен|прогресс).{0,22}(?:исчез|пропа|слет|сброс|повреж|удал|ст[её]р)|(?:невозможно|не могу|нельзя).{0,14}(?:пройти|продолж|сохран)|пройти невозможно|софтлок/i,
  performance:
    /stutter|(?:frame.?rate|frames?|fps).{0,15}(?:drop|dip|plummet|tank|unstable|fall|hitch|low)|(?:drop|dip|fall|tank|unstable|low|poor|inconsistent).{0,15}(?:frames?|fps)|performance (?:drops|issues|dips|is poor|is awful)|(?:просад|проседа|провал|пада|паден|упал|низк|скач|нестабил).{0,20}(?:кадр|fps|фпс)|(?:кадр|fps|фпс).{0,14}(?:пада|просед|скач|упал|нестабил)|тормоз|фриз|подлаг|заикани|подтормажива/i,
  controls:
    /input (?:lag|delay|latency)|(?:drop|miss|ignor|unrespons|clunky|bad|poor|delay|sluggish|awkward|terrible|laggy).{0,16}(?:controls?|buttons?|inputs?|key presses)|(?:inputs?|controls?|buttons?|presses).{0,20}(?:delay|miss|ignor|drop|unrespons|clunky|lag|register|awful|sluggish|fail|broken)|(?:can['’]t|cannot|unable to|no|missing|doesn['’]?t let you).{0,18}(?:rebind|remap|chang\w* .{0,8}(?:key|button))|(?:не (?:срабаты|реагир|регистр|видит)|задерж|пропуска|игнор|неудоб|пропад|теря).{0,16}(?:нажат|управлен|кноп|ввод|команд)|(?:нажат|управлен|кноп|ввод|геймпад).{0,17}(?:не (?:работ|реагир|срабаты|регистр)|пропад|задерж|игнор|теря|неудоб)|(?:нельзя|невозможно|не могу).{0,12}переназнач/i,
  network:
    /disconnect(?:s|ing|ed|ion)?|lost connection|(?:connection|matchmaking|server).{0,20}(?:failed?|error|down|lost|drop|disconnect|timeout|unstable)|(?:kicked|dropped).{0,15}(?:server|match|lobby)|can(?:not|['’]t) connect|разрыв.{0,8}(?:связ|соедин)|(?:отключ|выкин|выбрас|выкидыв|отвал|теря|рв[её]т|потер|обрыва).{0,20}(?:сервер|сет|соедин|матч|связ)|(?:сервер|соедин|связь).{0,15}(?:отвал|теря|недоступ|разрыва|выкидыв|обрыва|пада|потер)|не (?:могу |уда[её]тся )?подключ/i,
  bugs: /\b(?:bugs?|buggy|glitch(?:y|es)?|technical issues?)\b|(?:^|[^\p{L}])(?:баг(?:и|ов|ами|а)?|глюк\p{L}*|забагован\p{L}*|техническ\p{L}* ошиб\p{L}*)(?!\p{L})/iu,
}
const negatives =
  /(?:\b(?:no|never|zero|without|neither|haven['’]?t|hasn['’]?t|doesn['’]?t|didn['’]?t|don['’]?t|not|rarely if ever|fixed|resolved|removed|eliminated|free of|prevented)\b|(?:^|\s)(?:не|нет|ни|без|никаких|никогда|исправ\p{L}*|устран\p{L}*|избав\p{L}*))[^.,!?]{0,40}$/iu
const negAfter =
  /^(?:[- ]free\b|.{0,22}\b(?:fixed|resolved|gone|disappeared|never happened|no more|perfectly|correctly|smoothly)\b|.{0,20}(?:исправ|почини|устран|не (?:было|замет|случ|встреч|наблю|испыты|возник|увид)|пропали|больше нет|ни разу|нет(?:[\s,.]|$)|без проблем))/i
export const clauses = (text) =>
  text
    .split(/(?:[.!?;\n]+|(?:,\s*|\s+)(?:but|however|though|yet|но|однако|зато|а)(?=\s|,))/iu)
    .map((t) => t.trim())
    .filter(Boolean)

// Preserve a contiguous span around the match. One statement cannot vote twice per topic.
export function excerpt(text, index, width = 10) {
  const words = [...text.matchAll(/\S+/g)]
  const at = words.findIndex((m) => m.index + m[0].length > index)
  const start = Math.max(0, Math.min(at - 4, words.length - width))
  return words
    .slice(start, start + width)
    .map((m) => m[0])
    .join(' ')
}
export function detect(text, { firstPass = false } = {}) {
  const found = new Map()
  for (const clause of clauses(text)) {
    if (
      /^.{0,10}(?:bugs?,?\s+crashes? & stability)|crash bandicoot|crash course|crash landing|crash test|столкновени[ея] машин/i.test(
        clause,
      )
    )
      continue
    let specific = false
    for (const [topic, re] of Object.entries(patterns)) {
      if (topic === 'bugs' && specific) continue
      const m =
        re.exec(clause) ||
        (!firstPass &&
          topic === 'network' &&
          /\b(?:los(?:ing|e|es)|dropping)\s+(?:my |the )?connection\b/i.exec(clause))
      if (!m) continue
      if (
        !firstPass &&
        topic === 'crash' &&
        /\b(?:cars?|vehicles?|planes?|trucks?|drivers?)\s+crash(?:ing|ed|es)?\b|\bcrash(?:ing|ed|es)? into\b/i.test(
          clause,
        )
      )
        continue
      const prefix = clause.slice(0, m.index),
        suffix = clause.slice(m.index + m[0].length)
      if (negatives.test(prefix) || negAfter.test(suffix) || /^(?:es|ing)?[- ]free\b/i.test(suffix))
        continue
      if (
        topic === 'bugs' &&
        /(?:bugs?,?\s+crashes? & stability|bug fixes|bug reports|catch(?:ing)? bugs|insects?)/i.test(
          clause,
        )
      )
        continue
      if (topic === 'crash' && /bugs?,?\s+crashes? & stability/i.test(clause)) continue
      specific = true
      if (!found.has(topic)) found.set(topic, excerpt(clause, m.index))
    }
  }
  return found
}

export function scan(reviews) {
  const counts = [],
    groups = []
  let total = 0,
    negative = 0,
    positive = 0
  for (const role of ['critics', 'users']) {
    const seen = new Set()
    for (const row of reviews[role]) {
      const platform = row.platform || 'Без платформы'
      const key = platform + '|' + row.text.trim().replace(/\s+/g, ' ').toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      let base = counts.find((c) => c.platform === platform && c.role === role)
      if (!base) {
        base = { role, platform, total: 0 }
        counts.push(base)
      }
      base.total++
      if (role === 'users' && Number.isFinite(row.score)) {
        total++
        if (row.score >= 7) positive++
        if (row.score <= 4) negative++
      }
      for (const [topic, quote] of detect(row.text)) {
        let group = groups.find((g) => g.platform === platform && g.role === role && g.topic === topic)
        if (!group) {
          group = { role, platform, topic, hits: 0, examples: [] }
          groups.push(group)
        }
        group.hits++
        if (group.examples.length < 3) group.examples.push({ quote, score: row.score })
      }
    }
  }
  return { counts, groups, mood: { total, negative, positive } }
}

export function report(survey, topic, platform = '', role = '') {
  const matches = (x) => (!platform || x.platform === platform) && (!role || x.role === role)
  const groups = (survey?.groups || []).filter((g) => g.topic === topic && matches(g))
  const counts = (survey?.counts || []).filter(matches)
  const sum = (rows, k) => rows.reduce((t, r) => t + r[k], 0)
  const split = (who) => ({
    hits: sum(
      groups.filter((g) => g.role === who),
      'hits',
    ),
    total: sum(
      counts.filter((c) => c.role === who),
      'total',
    ),
  })
  const hits = sum(groups, 'hits')
  const index = ['crash', 'progress'].includes(topic) ? 2 : 1
  return {
    hits,
    total: sum(counts, 'total'),
    critics: split('critics'),
    users: split('users'),
    groups,
    priority: !hits ? 0 : index === 2 && hits >= 2 ? 3 : index === 2 || hits >= 3 ? 2 : 1,
  }
}

export function ticket(game, topic, platform = '') {
  const r = report(game.survey, topic, platform)
  if (!r.hits) return null
  const [, title, step, metric] = topics[topic]
  const systems = [...new Set(r.groups.map((g) => g.platform))].join(', ')
  const summary = game.title + ' · ' + title + ' · ' + systems
  const details = [
    'Гипотеза по отзывам. Воспроизведение не подтверждено.',
    'Игроки — ' +
      r.users.hits +
      ' из ' +
      r.users.total +
      '. Критики — ' +
      r.critics.hits +
      ' из ' +
      r.critics.total +
      '.',
    ...r.groups.flatMap((g) =>
      g.examples.map(
        (e) =>
          '«' + e.quote + '» (' + g.platform + ', ' + (g.role === 'users' ? 'игрок' : 'критик') + ')',
      ),
    ),
    step,
    metric + ' в сравнении с предыдущей сборкой на той же платформе.',
    'https://www.metacritic.com/game/' + game.slug + '/',
  ].join('\n')
  return { summary, details, priority: ['', 'Low', 'Medium', 'High'][r.priority] }
}
export function jira(issue) {
  const safe = (s) => '"' + (/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  return (
    '\ufeffSummary,Description,Issue Type,Priority\r\n' +
    [issue.summary, issue.details, 'Task', issue.priority].map(safe).join(',') +
    '\r\n'
  )
}
