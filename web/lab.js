import { topics, report, ticket, jira, detect } from '../src/signals.js'
import { issues, ask, questions } from '../src/research.js'
import { evaluate } from '../src/quality.js'
import { short } from './catalog.js'
import { compute, cancelModel } from './local.js'
import { draft, preferred, qaRequest, planDetails } from '../src/planner.js'
import answers from '../sample/answers.json' with { type: 'json' }
import { compose, evidenceFor, cachedPlan, firstQuestion } from '../src/answer.js'
import vectors from '../sample/vectors.json' with { type: 'json' }
const tabs = {
  qa: 'Проверка QA',
  ask: 'Ask Playpulse',
  compare: 'Сравнение',
  quality: 'Качество ИИ',
  tour: 'Обзор · 65 с',
}
export const isLab = (t) => Object.hasOwn(tabs, t)
const h = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const page = () => document.querySelector('#lab')
const el = (id) => document.getElementById(id)
const ratio = (x) => (x.total ? '<b>' + x.hits + '</b> из ' + x.total : 'Нет текстов')
const choose = (id, name, options, current) =>
  '<label class="chooser"><span>' +
  name +
  '</span><select id="' +
  id +
  '">' +
  options
    .map(
      ([k, v]) =>
        '<option value="' + h(k) + '" ' + (k === current ? 'selected' : '') + '>' + h(v) + '</option>',
    )
    .join('') +
  '</select><i data-lucide="chevron-down"></i></label>'
const gameURL = (g) => '#game/' + g.slug
const ref = (g, role, p) => {
  const slug = g.platforms.find((x) => x.name === p)?.slug
  return (
    '<a class="original" target="_blank" rel="noopener" href="https://www.metacritic.com/game/' +
    g.slug +
    '/' +
    (role === 'users' ? 'user' : 'critic') +
    '-reviews/' +
    (slug ? '?platform=' + slug : '') +
    '">Metacritic</a>'
  )
}
const source = (g, role, p, score, quote) =>
  '<div class="citation"><div>' +
  (role === 'users' ? 'Игрок' : 'Критик') +
  ' · ' +
  h(short(p)) +
  (score != null ? ' · ' + h(score) + '/' + (role === 'users' ? 10 : 100) : '') +
  ' ' +
  ref(g, role, p) +
  '</div><q>' +
  h(quote) +
  '</q></div>'
const date = (t) => new Date(t).toLocaleDateString('ru', { timeZone: 'UTC' })
const pic = (g) => (g.cover ? '<img src="' + h(g.cover) + '" alt="" loading="lazy">' : '')
const title = (g) =>
  '<a class="game-name" href="' + gameURL(g) + '">' + pic(g) + '<span>' + h(g.title) + '</span></a>'
const gameOptions = (games) =>
  games.map((g) => [g.slug, g.title]).sort((a, b) => a[1].localeCompare(b[1]))
const tagRank = ['Нет жалоб', 'Низкий', 'Средний', 'Высокий']
const percent = (n) => (n == null ? '—' : Math.round(n * 100) + '%')
const qaURL = (g, k, p) => '#qa/' + g.slug + '/' + k + '/' + encodeURIComponent(p || '')
function timeline(g) {
  const data = g.history.filter((x) => x.total)
  const last = data.at(-1)
  if (!last) return '<p class="explain">Нет текстовых отзывов с оценками игроков.</p>'
  return (
    '<div class="timeline">' +
    data
      .slice(-7)
      .map(
        (x) =>
          '<div><time>' +
          h(x.day.slice(5).split('-').reverse().join('.')) +
          '</time><div class="meter" role="img" aria-label="' +
          x.positive +
          ' положительных, ' +
          x.negative +
          ' отрицательных из ' +
          x.total +
          '"><i style="width:' +
          (100 * x.positive) / x.total +
          '%"></i><i style="width:' +
          (100 * (x.total - x.positive - x.negative)) / x.total +
          '%"></i></div><span>' +
          x.positive +
          ' / ' +
          (x.total - x.positive - x.negative) +
          ' / ' +
          x.negative +
          '</span></div>',
      )
      .join('') +
    '</div><div class="legend"><span>7–10</span><span>5–6</span><span>0–4</span></div><p class="explain">Оценки в текстовых отзывах игроков по всем платформам. ' +
    (data.length === 1
      ? 'Есть один замер. Динамика появится после повторного обхода в другой день.'
      : 'Последние ' + Math.min(data.length, 7) + ' замеров по дням UTC. Состав выборки меняется.') +
    '</p>'
  )
}
function qa(games, [slug, key, p]) {
  const list = issues(games)
  const g =
    games.find((g) => g.slug === slug) ||
    games.find((g) => g.slug === 'stage-tour') ||
    list[0]?.game ||
    games[0]
  const options = g.survey?.counts || []
  const platforms = [...new Set([...g.platforms.map((x) => x.name), ...options.map((x) => x.platform)])]
  const primaryTopic = issues([g])[0]?.topic || 'crash'
  const topic = Object.hasOwn(topics, key) ? key : primaryTopic
  const platform = platforms.includes(p) ? p : ''
  const r = report(g.survey, topic, platform),
    task = ticket(g, topic, platform)
  const records = r.groups
    .flatMap((x) => x.examples.map((e) => source(g, x.role, x.platform, e.score, e.quote)))
    .join('')
  const top = list.filter((x) => x.game.slug !== g.slug).slice(0, 5)
  const totals = Object.entries(topics).map(([id, [label]]) => [
    id,
    label,
    report(g.survey, id, platform).hits,
  ])
  const go = (k, v) => (location.hash = qaURL(g, k, v))
  page().innerHTML =
    '<div class="labtitle"><div><h1>Из отзывов в задачу QA</h1><p>Проверьте жалобу на конкретной платформе и выгрузите план проверки.</p></div>' +
    choose('pick', 'Игра', gameOptions(games), g.slug) +
    '</div>' +
    '<section class="workbench"><section class="labbox">' +
    title(g) +
    '<div class="labrow systems">' +
    ['', ...platforms]
      .map(
        (v) =>
          '<button data-system="' +
          h(v) +
          '" aria-pressed="' +
          (platform === v) +
          '">' +
          h(short(v) || 'Все платформы') +
          '</button>',
      )
      .join('') +
    '</div>' +
    '<div class="topiclist">' +
    totals
      .map(
        ([id, label, n]) =>
          '<button data-topic="' +
          id +
          '" aria-pressed="' +
          (topic === id) +
          '">' +
          label +
          '<b>' +
          n +
          '</b></button>',
      )
      .join('') +
    '</div>' +
    '<p class="explain">' +
    (g.survey
      ? (g.snapshot ? 'Снимок отзывов · ' : 'Обход · ') +
        date(g.at) +
        '. Каждый текст учитывается один раз в каждой теме.'
      : 'Разметка появится при следующем обходе игры.') +
    '</p>' +
    '<h3 class="divider">Настроение игроков</h3>' +
    timeline(g) +
    '</section>' +
    '<section class="labbox focus"><div class="labrow between"><h2>' +
    topics[topic][0] +
    '</h2>' +
    (r.hits
      ? '<span class="rank r' + r.priority + '">' + tagRank[r.priority] + ' приоритет</span>'
      : '') +
    '</div>' +
    '<div class="tallies"><div><span>Игроки</span>' +
    ratio(r.users) +
    '</div><div><span>Критики</span>' +
    ratio(r.critics) +
    '</div></div>' +
    '<p class="explain">Сколько текстов упоминают проблему. Реальную частоту сбоев можно узнать по телеметрии.</p>' +
    (task
      ? '<details class="ticket"><summary>Показать задачу для QA</summary><h3>' +
        h(task.summary) +
        '</h3><p>Воспроизведение пока не подтверждено.</p><div id="qa-draft"></div>' +
        '<details class="agent"><summary>Уточнить сценарий с Qwen3</summary><label>Условия проверки<input id="context" maxlength="160" placeholder="Например, после сворачивания игры"></label><p class="explain">Явное условие сразу задаст сценарий. В остальных случаях Qwen3 оценит варианты по цитатам. Первая загрузка около 630 МБ.</p><button class="secondary" id="qa-create">Подобрать сценарий</button><p id="qa-state" role="status"></p></details><p><strong>Что измерить</strong><br>' +
        h(topics[topic][3]) +
        ' по сравнению с предыдущей сборкой.</p><div class="labrow"><button class="primary" id="csv">CSV для Jira</button><button class="secondary" id="copy-task">Скопировать</button></div><p id="copy-note" role="status"></p></details>' +
        records +
        '<details class="method"><summary>Как определён приоритет</summary>Вылет или потерю прогресса с двумя и более упоминаниями проверяем в первую очередь. Одно такое сообщение или три по любой другой теме дают средний приоритет. Остальные требуют уточнения. До трёх цитат на группу и платформу.</details>'
      : '<div class="quiet">' +
        (r.total
          ? 'Явных жалоб в этой выборке нет. Этого недостаточно, чтобы исключить проблему.'
          : 'Здесь пока нет размеченных текстов. Выберите другую платформу или игру.') +
        '</div>') +
    '</section></section>' +
    (top.length
      ? '<h2 class="divider">Ещё в очереди на проверку</h2><div class="other">' +
        top
          .map(
            (x) =>
              '<a href="' +
              qaURL(x.game, x.topic, '') +
              '"><span>' +
              h(x.game.title) +
              '</span><b>' +
              topics[x.topic][0] +
              ' · ' +
              x.hits +
              '/' +
              x.total +
              '</b></a>',
          )
          .join('') +
        '</div>'
      : '')
  el('pick').onchange = (e) => (location.hash = '#qa/' + e.target.value)
  page()
    .querySelectorAll('[data-system]')
    .forEach((b) => (b.onclick = () => go(topic, b.dataset.system)))
  page()
    .querySelectorAll('[data-topic]')
    .forEach((b) => (b.onclick = () => go(b.dataset.topic, platform)))
  if (!task) return
  const original = task.details
  function showPlan(id, context = '', explicit = false) {
    const plan = draft(g, topic, platform, id, context)
    const label = explicit ? 'План по заданному условию' : 'План проверки · Qwen3'
    if (!plan) {
      el('qa-draft').textContent = topics[topic][2]
      return
    }
    el('qa-draft').innerHTML =
      '<div class="overline">' +
      label +
      '</div><p>' +
      h(plan.hypothesis) +
      '</p><ol>' +
      plan.steps.map((x) => '<li>' + h(x) + '</li>').join('') +
      '</ol>'
    task.details = planDetails(original, topic, plan, label)
  }
  showPlan(g.plans?.[topic])
  const context = el('context')
  context.oninput = () => {
    el('qa-create').textContent =
      preferred(topic, context.value) != null ? 'Применить условие' : 'Подобрать сценарий'
  }
  el('qa-create').onclick = async (e) => {
    const state = el('qa-state')
    const value = context.value.trim()
    const fixed = preferred(topic, value)
    if (fixed != null) {
      showPlan(fixed, value, true)
      state.textContent = 'Найден подходящий сценарий без загрузки модели. Условие включено в экспорт.'
      return
    }
    context.disabled = true
    try {
      const { choice } = await compute(e.currentTarget, state, {
        task: 'qa',
        request: qaRequest(topic, r.groups, value),
      })
      if (!state.isConnected) return
      showPlan(choice, value)
      state.textContent = 'План обновлён. Эти же шаги войдут в CSV.'
    } catch (err) {
      state.textContent = err.message
    } finally {
      context.disabled = false
    }
  }
  el('csv').onclick = () => {
    const url = URL.createObjectURL(new Blob([jira(task)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = g.slug + '-' + topic + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  el('copy-task').onclick = async () => {
    const text = task.summary + '\n' + task.details
    try {
      await navigator.clipboard.writeText(text)
      el('copy-note').textContent = 'Текст задачи скопирован'
    } catch {
      el('copy-note').textContent = text
    }
  }
}
function askPage(games, [q], request, search = null) {
  const query = (q || firstQuestion).slice(0, 240)
  const { summary, scope, docs } = ask(games, query, search)
  const cached = Object.hasOwn(vectors, query)
  const savedPlan = cachedPlan(answers, query, docs)
  const indexed = games.reduce((n, g) => n + (g.indexed || 0), 0)
  const direct = docs.some((d) => d.ratings || d.video || (d.topic && !search))
  page().innerHTML =
    '<div class="ask-wrap"><div class="labtitle"><div><h1>Ask Playpulse</h1><p>Поиск по оценкам, темам и цитатам из ' +
    games.length +
    ' игр. Разметка жалоб есть у ' +
    games.filter((x) => x.survey).length +
    '.</p></div></div>' +
    '<form id="ask-form"><input aria-label="Вопрос о каталоге" type="search" maxlength="240" required value="' +
    h(query) +
    '"><button class="primary">Спросить</button></form>' +
    '<div class="labrow prompts">' +
    '<button>' +
    h(Object.keys(vectors)[0]) +
    '</button><details class="more-questions"><summary>Ещё вопросы</summary><div class="labrow">' +
    [...Object.keys(vectors).slice(1), ...questions]
      .map((x) => '<button>' + h(x) + '</button>')
      .join('') +
    '</div></details>' +
    '</div>' +
    '<div class="ai-tools"><div class="labrow">' +
    (!direct && indexed
      ? '<button id="semantic" class="secondary">' +
        (search ? 'Вернуть быстрый поиск' : 'Найти по смыслу') +
        '</button>'
      : '') +
    (docs.length
      ? '<button class="secondary" id="generate">' +
        (savedPlan ? 'Пересчитать на устройстве' : 'Разбор с Qwen3') +
        '</button>'
      : '') +
    '</div><p class="explain">' +
    (savedPlan
      ? 'Для повторного расчёта на устройстве понадобится '
      : direct
        ? 'Фильтры и счётчики сохранены. '
        : 'В индексе ' +
          indexed +
          ' фрагментов. ' +
          (cached ? 'Для этого примера вектор уже готов. ' : 'MiniLM · около 135 МБ. ')) +
    (docs.length ? 'Qwen3 · около 630 МБ. ' : '') +
    'Модели загружаются по кнопке и работают в браузере.</p><div role="status" id="model-status"></div></div>' +
    '<section class="labbox answer"><div class="overline">' +
    (search ? 'MiniLM + BM25' + (scope ? ' · ' : '') : 'По данным каталога ') +
    h(scope) +
    '</div><h2>' +
    h(summary) +
    '</h2><div id="synthesis" aria-live="polite"></div>' +
    docs
      .map(
        (d, i) =>
          '<article class="doc" id="evidence-' +
          (i + 1) +
          '"><div class="labrow between">' +
          title(d.game) +
          '<span>[' +
          (i + 1) +
          ']' +
          (d.similarity != null ? ' · cos ' + d.similarity.toFixed(2).replace('.', ',') : '') +
          '</span></div><p>' +
          h(d.text) +
          '</p>' +
          (d.ratings
            ? '<p>' + h(d.platform) + '</p>'
            : d.video
              ? '<a class="original" href="https://www.youtube.com/watch?v=' +
                h(d.video.id) +
                '&t=' +
                Number(d.video.sec) +
                's" target="_blank" rel="noopener">Момент в видео</a>'
              : source(d.game, d.role, d.platform, d.score, d.quote)) +
          (d.topic
            ? '<a class="original" href="' +
              qaURL(d.game, d.topic, d.filter) +
              '">Все примеры и задача QA</a>' +
              (d.game.snapshot ? ' · Снимок ' + date(d.game.at) : '')
            : '') +
          '</article>',
      )
      .join('') +
    '</section>' +
    '<p class="explain">Быстрый ответ формируют фильтры и поиск BM25 по сводкам. Число упоминаний считается по размеченным текстам. Платформу можно указать в вопросе.</p></div>'
  if (savedPlan) el('synthesis').after(page().querySelector('.ai-tools'))
  const send = (v) => {
    if (v.trim()) location.hash = '#ask/' + encodeURIComponent(v.trim())
  }
  el('ask-form').onsubmit = (e) => {
    e.preventDefault()
    send(e.target.querySelector('input').value)
  }
  page()
    .querySelectorAll('.prompts button')
    .forEach((b) => (b.onclick = () => send(b.textContent)))
  const status = el('model-status')
  async function semantic(button) {
    if (search) {
      askPage(games, [query], request, false)
      return
    }
    try {
      const vector = cached
        ? vectors[query]
        : (await compute(button, status, { task: 'embed', question: query })).vector
      if (!status.isConnected) return
      status.textContent = 'Сопоставляем с индексом…'
      const index = await request('index')
      if (!status.isConnected) return
      askPage(games, [query], request, { vector, index })
    } catch (error) {
      status.textContent = error.message
    }
  }
  if (el('semantic')) el('semantic').onclick = (e) => semantic(e.currentTarget)
  if (cached && search === null && el('semantic')) semantic(el('semantic'))
  function renderPlan(plan, ready) {
    const result = compose(docs, plan)
    const output = el('synthesis')
    output.innerHTML =
      '<div class="overline">Разбор Qwen3 · ' +
      (ready ? 'рассчитан заранее' : 'на этом устройстве') +
      '</div>' +
      result.observations
        .map(
          (o) =>
            '<p><button class="jump" data-jump="' +
            o.id +
            '">[' +
            o.id +
            ']</button> <b>' +
            h(o.label) +
            '</b> ' +
            (!scope.includes(o.game) && !o.label.startsWith(o.game) ? h(o.game) + ' · ' : '') +
            h(o.text) +
            '</p>',
        )
        .join('') +
      '<p>' +
      h(result.caveat) +
      '</p><strong>Следующий шаг</strong><p>' +
      h(result.next) +
      ' ' +
      h(result.action) +
      '</p>'
    output.querySelectorAll('[data-jump]').forEach(
      (b) =>
        (b.onclick = () =>
          el('evidence-' + b.dataset.jump).scrollIntoView({
            block: 'center',
            behavior: 'smooth',
          })),
    )
  }
  if (savedPlan) renderPlan(savedPlan, true)
  if (el('generate'))
    el('generate').onclick = async (e) => {
      try {
        const { plan } = await compute(e.currentTarget, status, {
          task: 'answer',
          question: query,
          records: evidenceFor(docs),
        })
        if (!status.isConnected) return
        status.textContent = ''
        renderPlan(plan, false)
      } catch (error) {
        status.textContent = error.message
      }
    }
}
function compare(games, [a, b, p]) {
  const get = (slug, fallback, other) =>
    games.find((g) => g.slug === slug && g !== other) ||
    games.find((g) => g.slug === fallback && g !== other) ||
    games.find((g) => g !== other)
  const left = get(a, 'waltz-and-jam'),
    right = get(b, 'rayman-legends-retold', left)
  if (!right) {
    page().textContent = 'Для сравнения нужны две игры.'
    return
  }
  const pair = [left, right]
  const names = [...new Set(pair.flatMap((g) => g.platforms.map((x) => x.name)))]
  const both = names.filter((n) => pair.every((g) => g.platforms.some((x) => x.name === n)))
  const name = names.includes(p) ? p : both.includes('PC') ? 'PC' : both[0] || names[0] || ''
  const ports = pair.map((g) => g.platforms.find((x) => x.name === name))
  const winner = (key) =>
    ports.every((x) => x?.[key] != null && !x.stale) && ports[0][key] !== ports[1][key]
      ? Number(ports[0][key] < ports[1][key])
      : -1
  const columns = pair
    .map((g, i) => {
      const plat = ports[i]
      return (
        '<div class="labbox">' +
        choose(
          'side' + i,
          i ? 'Вторая игра' : 'Первая игра',
          gameOptions(games.filter((x) => x !== pair[1 - i])),
          g.slug,
        ) +
        title(g) +
        '<div class="tallies">' +
        ['meta', 'user']
          .map(
            (k, j) =>
              '<div><span>' +
              (j ? 'User Score' : 'Metascore') +
              '</span><b class="' +
              (winner(k) === i ? 'wins' : '') +
              '">' +
              (plat?.[k] ?? '—') +
              '</b> / ' +
              (j ? 10 : 100) +
              '</div>',
          )
          .join('') +
        '</div>' +
        (!plat
          ? '<p>Игра не представлена на этой платформе.</p>'
          : plat.stale
            ? '<p>Последняя доступная оценка устарела.</p>'
            : '') +
        '<h3 class="divider">Отзывы о версии для ' +
        h(short(name)) +
        '</h3>' +
        ['critics', 'users']
          .map((role) => {
            const lines = [g[role].pro, g[role].con].filter((x) => x?.platform === name)
            return (
              '<h4>' +
              (role === 'users' ? 'Игроки' : 'Критики') +
              '</h4>' +
              (lines.length
                ? lines
                    .map(
                      (v) =>
                        '<details><summary>' +
                        h(v.text) +
                        '</summary>' +
                        source(g, role, name, v.score, v.quote) +
                        '</details>',
                    )
                    .join('')
                : '<p class="explain">Нет выбранных цитат для этой версии.</p>')
            )
          })
          .join('') +
        '<h3 class="divider">Настроение на всех платформах</h3>' +
        timeline(g) +
        '<a class="original" href="' +
        qaURL(g, issues([g], name)[0]?.topic || 'crash', name) +
        '">Жалобы и задачи QA</a></div>'
      )
    })
    .join('')
  page().innerHTML =
    '<div class="labtitle"><div><h1>Сравнение игр</h1><p>Зелёным выделена более высокая оценка на одной платформе.</p></div><div class="labrow">' +
    names
      .map(
        (n) =>
          '<button data-plat="' +
          h(n) +
          '" aria-pressed="' +
          (n === name) +
          '">' +
          h(short(n)) +
          '</button>',
      )
      .join('') +
    '</div></div><div class="compare">' +
    columns +
    '</div>'
  const change = (v) =>
    (location.hash =
      '#compare/' + el('side0').value + '/' + el('side1').value + '/' + encodeURIComponent(v))
  for (const id of ['side0', 'side1']) el(id).onchange = () => change('')
  page()
    .querySelectorAll('[data-plat]')
    .forEach((b) => (b.onclick = () => change(b.dataset.plat)))
}
function quality(games, [split]) {
  const dev = split === 'dev'
  const { before, initial, now, trials, correct } = evaluate(dev ? 'dev' : 'check')
  const tags = (arr) => arr.map((k) => topics[k][0]).join(', ') || 'Нет жалобы'
  const num = (v) => (v == null ? '—' : v.toFixed(2).replace('.', ','))
  const available = games.filter((g) => g.survey)
  const total = available.reduce((s, g) => s + g.survey.counts.reduce((n, c) => n + c.total, 0), 0)
  page().innerHTML =
    '<div class="labtitle"><div><h1>Качество анализа</h1><p>В каталоге размечено ' +
    total +
    ' текстов из ' +
    available.length +
    ' игр. Тест детектора ниже проводится отдельно.</p></div><div class="labrow"><a href="#quality" aria-current="' +
    !dev +
    '">Проверка · 14</a><a href="#quality/dev" aria-current="' +
    dev +
    '">Разработка · 28</a></div></div>' +
    '<div class="workbench"><div class="labbox"><h2>Есть ли техническая жалоба?</h2><p class="explain">Синтетические примеры на русском и английском. До — базовые выражения для ошибок и частоты кадров. Тест — первый прогон по шести категориям. Повтор — после разбора ошибок на тех же данных.</p>' +
    '<table><thead><tr><th>Метрика</th><th>До</th><th>Тест</th><th>Повтор</th></tr></thead><tbody>' +
    Object.entries({
      precision: 'Точность',
      recall: 'Полнота',
      f1: 'F1',
      fp: 'Ложные тревоги',
      fn: 'Пропуски',
    })
      .map(
        ([k, label]) =>
          '<tr><td>' +
          label +
          '</td><td>' +
          (k.startsWith('f') && k !== 'f1' ? before[k] : num(before[k])) +
          '</td><td>' +
          (['fp', 'fn'].includes(k) ? initial[k] : num(initial[k])) +
          '</td><td class="wins">' +
          (['fp', 'fn'].includes(k) ? now[k] : num(now[k])) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table><p>При повторе все категории совпали у ' +
    correct +
    ' из ' +
    trials.length +
    ' примеров.</p><p class="explain">Это проверка правил на небольшом наборе. Для оценки точности на живых отзывах нужна отдельная ручная разметка.</p></div>' +
    '<div class="labbox"><h2>Проверить свой пример</h2><textarea maxlength="1600" aria-label="Текст отзыва" id="try">The game drops to 20 FPS during fights. I had no crashes.</textarea><div id="result" role="status"></div><div class="labrow prompts">' +
    ['I enjoy playing FPS games.', 'Игра вылетает на старте.', 'За пять часов ни одного вылета.']
      .map((t) => '<button>' + h(t) + '</button>')
      .join('') +
    '</div><p class="explain">Можно ввести текст на русском или английском. Проверка выполняется в браузере.</p></div></div>' +
    '<details class="labbox trials" open><summary>Все примеры · ошибки первого прогона в начале</summary>' +
    trials
      .sort(
        (a, b) =>
          Number(tags(a.first) === tags(a.expected)) - Number(tags(b.first) === tags(b.expected)),
      )
      .map(
        (t) =>
          '<div><p>' +
          h(t.text) +
          '</p><span class="' +
          (tags(t.first) === tags(t.expected) ? 'wins' : 'wrong') +
          '">' +
          (tags(t.first) === tags(t.expected) ? 'Верно · ' : 'Ошибка · ') +
          tags(t.first) +
          '</span> <span>Ожидалось · ' +
          tags(t.expected) +
          '</span> <span>Повтор · ' +
          tags(t.actual) +
          '</span></div>',
      )
      .join('') +
    '</details>'
  const check = () => {
    const hit = detect(el('try').value)
    el('result').textContent = tags([...hit.keys()])
  }
  el('try').oninput = check
  page()
    .querySelectorAll('.prompts button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          el('try').value = b.textContent
          check()
        }),
    )
  check()
}
function tour() {
  const url = 'https://raw.githubusercontent.com/alexanderilinskii/playpulse/main/docs/playpulse.mp4'
  page().innerHTML =
    '<div class="ask-wrap"><div class="labtitle"><h1>Playpulse за 65 секунд</h1></div><video controls playsinline preload="metadata" aria-label="Разбор возможностей Playpulse с русскими титрами" src="' +
    url +
    '"></video><div class="labrow prompts"><a href="#game/edge-of-memories">Edge of Memories</a><a href="#qa/stage-tour/crash/PlayStation%205">Stage Tour</a><a href="#compare">Сравнение</a><a target="_blank" rel="noopener" href="https://github.com/alexanderilinskii/playpulse/blob/main/docs/playpulse.mp4">Открыть на GitHub</a></div></div>'
}
export async function lab(root, dest, games, request, draw) {
  const route = location.hash
  const args = route
    .slice(1)
    .split('/')
    .slice(1)
    .map((x) => {
      try {
        return decodeURIComponent(x)
      } catch {
        return ''
      }
    })
  const stick = root.querySelector('.lab') && root.dataset.view === dest
  root.dataset.view = dest
  if (!stick) window.scrollTo(0, 0)
  root.innerHTML =
    '<div class="lab"><div class="labnav">' +
    Object.entries(tabs)
      .map(
        ([id, label]) => '<a href="#' + id + '" aria-current="' + (dest === id) + '">' + label + '</a>',
      )
      .join('') +
    '</div><div id="lab"><div class="empty">Собираем данные…</div></div></div>'
  document.title = tabs[dest] + ' · Playpulse'
  try {
    if (dest === 'tour') {
      tour()
      return
    }
    const responses = await request('research')
    if (location.hash !== route) return
    const index = new Map(games.map((g) => [g.slug, g]))
    const data = responses.filter((g) => index.has(g.slug)).map((g) => ({ ...index.get(g.slug), ...g }))
    if (!data.length) {
      page().textContent = 'Данные появятся после импорта.'
      return
    }
    ;({ qa, ask: askPage, compare, quality })[dest](data, args, request)
    draw()
  } catch (e) {
    console.error(e)
    if (location.hash === route)
      page().innerHTML =
        '<div class="empty">Не удалось загрузить данные. <button id="retry">Повторить</button></div>'
    el('retry')?.addEventListener('click', () => lab(root, dest, games, request, draw))
  }
}
