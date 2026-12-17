import { lab, isLab } from './lab.js'
import { bindWhisper, whisperPanel, cancelModel } from './local.js'
import {
  createIcons,
  Search,
  LayoutGrid,
  Activity,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Monitor,
  Gamepad2,
  SlidersHorizontal,
  List,
  Play,
  Star,
  Clock3,
  RefreshCw,
  CalendarDays,
  Quote,
  Users,
  MessageSquareText,
  Plus,
  Minus,
  Radio,
  Database,
  Layers,
  BookOpen,
  Video,
  Sparkles,
  Eye,
  ChartNoAxesCombined,
  ArrowDownWideNarrow,
} from 'lucide'
import { select, short, platform } from './catalog.js'
const icons = {
  Search,
  LayoutGrid,
  Activity,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Monitor,
  Gamepad2,
  SlidersHorizontal,
  List,
  Play,
  Star,
  Clock3,
  RefreshCw,
  CalendarDays,
  Quote,
  Users,
  MessageSquareText,
  Plus,
  Minus,
  Radio,
  Database,
  Layers,
  BookOpen,
  Video,
  Sparkles,
  Eye,
  ChartNoAxesCombined,
  ArrowDownWideNarrow,
}
const icon = (name) => '<i data-lucide="' + name + '"></i>'
const draw = () => createIcons({ icons, attrs: { 'aria-hidden': 'true', 'stroke-width': 1.8 } })
const $ = (s) => document.querySelector(s)
const page = $('#page'),
  input = $('input')
const html = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const byId = (id) => games.find((g) => g.slug === id)
const link = (g) => '#game/' + g.slug
const date = (d) =>
  d
    ? new Date(d)
        .toLocaleDateString('ru-RU', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        })
        .replace(' г.', '')
    : 'Без даты'
const time = (t) =>
  new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const number = (n) => n.toLocaleString('ru-RU')
const tab = () => location.hash.slice(1).split('/')[0] || 'catalog'
const ext = (href, label, cls = '') =>
  '<a class="' +
  cls +
  '" rel="noopener noreferrer" target="_blank" href="' +
  html(href) +
  '">' +
  label +
  '</a>'
let games = [],
  slide = 0,
  filter = '',
  sort = 'featured',
  view = 'grid',
  amount = 30,
  monitor = null,
  noticeTimer,
  pollTimer,
  scrollTop = 0,
  previousTab = 'catalog'
let onlyVideo = false
let saved = new Set()
try {
  saved = new Set(JSON.parse(localStorage.playpulse || '[]'))
} catch {}
const request = async (path, post = false) => {
  const r = await fetch('/api/' + path, post ? { method: 'POST', headers: { 'X-Playpulse': '1' } } : {})
  const data = await r.json()
  if (!r.ok) throw Error(data.error || 'Ошибка соединения')
  return data
}
function notice(s) {
  $('#notice').textContent = s
  $('#notice').hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('#notice').hidden = true), 3200)
}
function bookmark(g) {
  const marked = saved.has(g.slug)
  return (
    '<button class="bookmark square" data-save="' +
    g.slug +
    '" aria-label="' +
    (marked ? 'Убрать из избранного' : 'В избранное') +
    ' · ' +
    html(g.title) +
    '" aria-pressed="' +
    marked +
    '">' +
    icon('bookmark') +
    '</button>'
  )
}
function badge(meta) {
  return (
    '<span title="Metascore из 100" class="score ' +
    (meta == null ? 'none' : meta >= 75 ? 'high' : meta >= 50 ? 'middle' : 'low') +
    '">' +
    (meta ?? '—') +
    '</span>'
  )
}
const user = (u) =>
  '<span class="user" title="User Score из 10">' +
  icon('star') +
  (u == null ? '—' : u.toFixed(1)) +
  '</span>'
const names = (g) => g.platforms.map((p) => short(p.name))
const photo = (src, alt = '', cls = '', lazy = true) =>
  src
    ? '<img ' +
      (lazy ? 'loading="lazy" ' : 'fetchpriority="high" ') +
      'referrerpolicy="no-referrer" class="' +
      cls +
      '" src="' +
      html(src) +
      '" alt="' +
      html(alt) +
      '">'
    : ''
document.addEventListener(
  'error',
  (e) => {
    if (e.target.tagName === 'IMG') {
      e.target.hidden = true
      e.target.parentElement.classList.add('missing')
    }
  },
  true,
)
const picks = [
  [
    'hela-of-mice-and-magic',
    'Сварите зелье для заболевшей ведьмы и отправляйтесь в путь по скандинавским лесам в роли крошечной мыши.',
  ],
  ['attack-on-titan-3', 'Сражайтесь с девятью титанами и исследуйте город с высоты крыш.'],
  ['petit-planet', 'Постройте дом и познакомьтесь с соседями на своей маленькой планете.'],
  [
    'warhammer-40000-dawn-of-war-iv',
    'Выберите одну из четырёх фракций и проведите армию через большую сюжетную кампанию.',
  ],
]
function hero() {
  const items = picks.filter(([id]) => byId(id))
  if (!items.length) return ''
  const [id, caption] = items[slide % items.length],
    g = byId(id)
  return (
    '<section class="hero scene' +
    slide +
    '" aria-label="Выбор редакции">' +
    photo(g.art, '', 'art', false) +
    '<div class="copy"><div class="kicker">' +
    icon('sparkles') +
    'В фокусе</div>' +
    '<h1>' +
    html(g.title) +
    '</h1><p>' +
    caption +
    '</p><div class="row"><a class="primary" href="' +
    link(g) +
    '">Об игре</a>' +
    bookmark(g) +
    '</div></div>' +
    '<div class="carousel"><div class="dots">' +
    items
      .map(
        (_, i) =>
          '<button aria-label="Слайд ' +
          (i + 1) +
          '" data-slide="' +
          i +
          '" class="' +
          (slide === i ? 'chosen' : '') +
          '"></button>',
      )
      .join('') +
    '</div>' +
    '<button class="square" data-slide="' +
    ((slide + items.length - 1) % items.length) +
    '" aria-label="Предыдущая игра">' +
    icon('chevron-left') +
    '</button>' +
    '<button class="square" data-slide="' +
    ((slide + 1) % items.length) +
    '" aria-label="Следующая игра">' +
    icon('chevron-right') +
    '</button></div></section>'
  )
}
function card(g, reason) {
  const p = platform(g, reason ? '' : filter)
  return (
    '<article class="card"><a href="' +
    link(g) +
    '"><div class="picture">' +
    photo(g.cover || g.art) +
    badge(p?.meta) +
    '</div>' +
    '<div class="info"><h3>' +
    html(g.title) +
    '</h3><div class="sub">' +
    user(p?.user) +
    '<span>' +
    html(reason || names(g).join(' · ')) +
    '</span></div></div></a>' +
    bookmark(g) +
    '</article>'
  )
}
const option = (key, name, current) =>
  '<option value="' +
  html(key) +
  '" ' +
  (key === current ? 'selected' : '') +
  '>' +
  html(name) +
  '</option>'
function catalogue() {
  const fav = tab() === 'saved'
  const platforms = new Map(games.flatMap((g) => g.platforms.map((p) => [p.slug, short(p.name)])))
  const list = select(
    games.filter((g) => (!fav || saved.has(g.slug)) && (!onlyVideo || g.hasVideo)),
    input.value,
    filter,
    sort,
  )
  const featured = !fav && !input.value && !filter && !onlyVideo
  page.innerHTML =
    (featured
      ? hero() +
        '<div class="quick"><a href="#qa/stage-tour/crash/PlayStation%205">' +
        icon('chart-no-axes-combined') +
        'Из отзывов в задачу QA</a><a href="#ask">' +
        icon('sparkles') +
        'Ask Playpulse</a><a href="#compare">' +
        icon('layers') +
        'Сравнить игры</a><a href="#tour">' +
        icon('play') +
        'Обзор · 65 с</a></div>'
      : '') +
    '<section class="catalogue"><div class="toolbar"><h2>' +
    (fav ? 'Избранное' : input.value ? 'Результаты поиска' : 'Каталог игр') +
    '<span class="count">' +
    list.length +
    '</span></h2><div class="controls row"><button class="videofilter" aria-label="Только игры с разбором летсплея" title="Только игры с разбором летсплея" aria-pressed="' +
    onlyVideo +
    '" id="only-video">' +
    icon('video') +
    '<span>С разбором</span></button><label class="select">' +
    icon('gamepad-2') +
    '<select aria-label="Платформа" id="filter">' +
    option('', 'Все платформы', filter) +
    Array.from(platforms)
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([k, v]) => option(k, v, filter))
      .join('') +
    '</select>' +
    icon('chevron-down') +
    '</label>' +
    '<label class="select">' +
    icon('arrow-down-wide-narrow') +
    '<select aria-label="Сортировка" id="sort">' +
    Object.entries({
      featured: 'Сначала с оценкой',
      new: 'Сначала новые',
      meta: 'По Metascore',
      user: 'По User Score',
      title: 'По названию',
    })
      .map(([k, v]) => option(k, v, sort))
      .join('') +
    '</select>' +
    icon('chevron-down') +
    '</label>' +
    '<div class="toggle">' +
    ['grid', 'list']
      .map(
        (v, i) =>
          '<button data-view="' +
          v +
          '" aria-label="' +
          (i ? 'Список' : 'Плитка') +
          '" aria-pressed="' +
          (v === view) +
          '">' +
          icon(i ? 'list' : 'layout-grid') +
          '</button>',
      )
      .join('') +
    '</div></div></div>' +
    (list.length
      ? '<div class="games ' +
        view +
        '">' +
        list
          .slice(0, amount)
          .map((g) => card(g))
          .join('') +
        '</div>' +
        (list.length > amount ? '<button class="more" id="more">Показать ещё</button>' : '')
      : '<div class="empty">' +
        (fav && !saved.size
          ? 'Пока ничего не сохранено. Нажмите на закладку у игры.'
          : 'Ничего не найдено.') +
        ' <button id="reset">Вернуться в каталог</button></div>') +
    '</section>'
  draw()
}
const platformLabel = (p) => html(short(p.name))
function digest(g) {
  if (!g.highlights?.length) return ''
  return (
    '<section class="digest"><div class="overline">Сводка Qwen3 · ' +
    (g.users.count + g.critics.count) +
    ' текстов в выборке</div>' +
    g.highlights
      .map(
        (d) =>
          '<div><strong>' +
          (d.role === 'critics' ? 'Критики' : 'Игроки') +
          '</strong><div>' +
          html(d.text) +
          '<details><summary>' +
          html(d.platform) +
          ' · Цитата</summary><q>' +
          html(d.quote) +
          '</q></details></div></div>',
      )
      .join('') +
    '<small>Модель выбрала по одному фрагменту на группу. Мнения отдельных авторов могут отличаться.</small></section>'
  )
}
function reviews(g, who, title) {
  const block = g[who],
    url =
      'https://www.metacritic.com/game/' +
      g.slug +
      '/' +
      (who === 'critics' ? 'critic' : 'user') +
      '-reviews/'
  return (
    '<section class="panel"><div class="row heading">' +
    icon(who === 'critics' ? 'message-square-text' : 'users') +
    '<h3>' +
    title +
    '</h3><span class="count">' +
    block.count +
    '</span></div>' +
    (block.count
      ? ['pro', 'con']
          .map((side) => {
            const r = block[side]
            if (!r)
              return (
                '<p class="muted">' +
                (side === 'pro' ? 'Явных плюсов' : 'Явных минусов') +
                ' в выборке нет.</p>'
              )
            return (
              '<div class="point ' +
              side +
              '">' +
              icon(side === 'pro' ? 'plus' : 'minus') +
              '<div>' +
              html(r.text) +
              '<details><summary>Источник</summary><small>' +
              html(r.platform) +
              ' · ' +
              (r.score ?? '—') +
              '/' +
              (who === 'critics' ? 100 : 10) +
              ' · ' +
              { reference: 'ИИ с проверкой источника', llm: 'Языковая модель', local: 'Анализ фраз' }[
                r.method
              ] +
              '</small><q>' +
              html(r.quote) +
              '</q></details></div></div>'
            )
          })
          .join('')
      : '<p class="muted">В выборке пока нет текстовых отзывов.</p>') +
    ext(url, 'Отзывы на Metacritic', 'source') +
    '</section>'
  )
}
const stamp = (sec) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
function video(v) {
  const msg = {
    'no-captions': 'Автор не открыл субтитры или нет подходящей дорожки.',
    limited: 'YouTube ограничил доступ к субтитрам.',
    silent: 'Не удалось выделить мнение автора из реплик в ролике.',
    'no-match': 'Подходящего прохождения в выдаче не нашлось.',
    unavailable: 'Поиск временно недоступен.',
  }
  const url = 'https://www.youtube.com/watch?v=' + v?.id
  if (!v?.id) return '<p class="muted">' + (msg[v?.state] || 'Поиск видео запланирован.') + '</p>'
  return (
    '<div class="panel video"><div>' +
    ext(url, icon('play') + html(v.title), 'row vtitle') +
    '<small>' +
    html(v.channel) +
    ' · ' +
    number(v.views) +
    ' просмотров · максимум среди ' +
    v.matched +
    ' из ' +
    v.searched +
    ' видео</small></div><p>' +
    html(v.text || msg[v.state]) +
    '</p>' +
    (v.text
      ? '<div class="row">' +
        [v.sec, v.extra]
          .filter(Number.isInteger)
          .map((s) => ext(url + '&t=' + s + 's', stamp(s), 'timecode'))
          .join('') +
        '<small>' +
        (v.asr === 'Whisper' ? 'Whisper' : v.auto ? 'Автосубтитры' : 'Субтитры') +
        ' · ' +
        html(v.lang) +
        '</small></div>'
      : '') +
    '</div>'
  )
}
async function detail(slug) {
  page.innerHTML = '<div class="empty">Загружаем игру…</div>'
  const g = await request('games/' + encodeURIComponent(slug))
  if (location.hash !== link(g)) return
  document.title = g.title + ' · Playpulse'
  const source = 'https://www.metacritic.com/game/' + g.slug + '/'
  const p = platform(g, filter) || platform(g, '')
  page.innerHTML =
    '<a class="back row" href="#' +
    previousTab +
    '">' +
    icon('chevron-left') +
    (previousTab === 'saved' ? 'Избранное' : 'Каталог игр') +
    '</a>' +
    '<div class="details"><div class="cover">' +
    photo(g.cover, g.title, '', false) +
    '</div><div class="about"><small>' +
    date(g.released) +
    ' · ' +
    html(g.genres.join(' · ')) +
    '</small>' +
    '<h1>' +
    html(g.title) +
    '</h1><p>' +
    html(g.developers.join(', ') || 'Разработчик не указан') +
    '</p><div class="row actions">' +
    (g.trailer
      ? ext(g.trailer, icon('play') + 'Трейлер', 'primary')
      : g.video?.id
        ? ext('https://www.youtube.com/watch?v=' + g.video.id, icon('play') + 'Летсплей', 'primary')
        : ext(
            'https://www.youtube.com/results?search_query=' + encodeURIComponent(g.title + ' gameplay'),
            icon('search') + 'Видео',
            'secondary',
          )) +
    ext(source, 'Metacritic', 'secondary') +
    '<a class="secondary" href="#qa/' +
    g.slug +
    '">Задачи QA</a><a class="secondary" href="#compare/' +
    g.slug +
    '">Сравнить</a>' +
    bookmark(g) +
    '</div>' +
    '<p class="description">' +
    html(g.description?.slice(0, 320) || 'Описание на Metacritic пока отсутствует.') +
    (g.description?.length > 320
      ? '<span id="rest" hidden>' +
        html(g.description.slice(320)) +
        '</span><button id="expand">… Читать полностью</button>'
      : '') +
    '</p></div>' +
    '<aside class="panel ratings"><h3>Оценки</h3><table><thead><tr><th>Платформа</th><th>Metascore</th><th>User Score</th></tr></thead><tbody>' +
    g.platforms
      .map(
        (x) =>
          '<tr ' +
          (x.slug === p?.slug ? 'class="selected"' : '') +
          '><td>' +
          platformLabel(x) +
          '</td><td>' +
          badge(x.meta) +
          '</td><td>' +
          user(x.user) +
          (x.stale ? ' *' : '') +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table><small>Обновлено ' +
    date(g.updated) +
    (g.platforms.some((x) => x.stale) ? ' · * предыдущая оценка' : '') +
    '</small></aside></div>' +
    '<h2>Что говорят об игре</h2>' +
    digest(g) +
    '<div class="columns">' +
    reviews(g, 'critics', 'Критики') +
    reviews(g, 'users', 'Игроки') +
    '</div>' +
    '<h2>Летсплей на YouTube</h2>' +
    video(g.video) +
    whisperPanel +
    '<h2>Похожие игры</h2>' +
    (g.similar.some((x) => x.similarity != null)
      ? '<p class="match-info">MiniLM сравнивает смысл описаний. Также учитываются серия, жанр, студия и платформы. Число на карточке — косинусное сходство описаний, от −1 до 1.</p>'
      : '') +
    '<div class="games grid similar">' +
    g.similar
      .map((x) =>
        byId(x.slug)
          ? card(
              byId(x.slug),
              (x.similarity == null ? '' : x.similarity.toFixed(2).replace('.', ',') + ' · ') + x.reason,
            )
          : '',
      )
      .join('') +
    '</div>'
  bindWhisper(page)
  draw()
}
const labels = {
  running: 'В работе',
  interrupted: 'Прервано',
  done: 'Завершено',
  partial: 'Частично',
  failed: 'Ошибка',
}
function dashboard() {
  const m = monitor
  if (!m) {
    page.innerHTML = '<div class="empty">Проверяем состояние…</div>'
    return
  }
  const r = m.runs[0],
    active = r?.status === 'running',
    events = r?.events || [],
    done = events.length
  const wait = Math.ceil(
    (120000 - (m.now - (m.runs.find((x) => x.trigger === 'manual')?.started || 0))) / 1000,
  )
  const stat = (name, value) =>
    '<div class="metric"><small>' + name + '</small><b>' + value + '</b></div>'
  page.innerHTML =
    '<div class="toolbar"><h2>Мониторинг</h2><button id="start" class="primary" ' +
    (active || wait > 0 ? 'disabled' : '') +
    '>' +
    icon('refresh-cw') +
    (active ? 'Идёт импорт' : wait > 0 ? 'Доступно через ' + wait + ' с' : 'Запустить импорт') +
    '</button></div>' +
    '<div class="panel"><div class="heading row">' +
    icon('activity') +
    '<h3>' +
    (r ? labels[r.status] : 'Ожидание запуска') +
    '</h3><small>' +
    (r?.source || 'New Releases') +
    '</small></div>' +
    '<div class="metrics">' +
    stat('В каталоге', m.total) +
    stat('Сегодня · UTC', m.today) +
    stat('Сохранено', (r?.done || 0) + ' / ' + (r?.target ?? 20)) +
    stat('Ошибки', r?.failed || 0) +
    '</div>' +
    '<progress value="' +
    done +
    '" max="' +
    (r?.target ?? 20) +
    '"></progress><p class="muted">' +
    (active
      ? 'Обработчик Metacritic · ' + (r.current ? html(r.current) : 'Сбор списка игр')
      : 'Обработчик свободен · до 20 игр каждый час') +
    ' · ' +
    time(m.now) +
    '</p></div>' +
    '<div class="video-stats row">' +
    icon('video') +
    '<b>YouTube</b><span>С разбором · ' +
    m.videos +
    '</span><span>В очереди · ' +
    m.pending +
    '</span></div>' +
    '<div class="columns logs"><section><h2>Журнал обработки</h2>' +
    (done
      ? events
          .slice()
          .reverse()
          .map(
            (e) =>
              '<div class="event"><small>' +
              time(e.at) +
              '</small><span>' +
              html(e.title || e.slug || 'Metacritic') +
              '</span>' +
              (e.ok ? (e.incomplete ? 'Частично' : icon('check')) : html(e.error)) +
              '</div>',
          )
          .join('')
      : '<p class="muted">События появятся после обработки.</p>') +
    '</section>' +
    '<section><h2>Запуски</h2>' +
    m.runs
      .map(
        (x) =>
          '<div class="event"><small>' +
          time(x.started) +
          '</small><span>' +
          (x.trigger === 'manual' ? 'Вручную' : 'Расписание') +
          ' · ' +
          x.source +
          '</span>' +
          labels[x.status] +
          ' · ' +
          x.done +
          '</div>',
      )
      .join('') +
    '</section></div>'
  draw()
}
let checking = false
async function poll() {
  if (checking) return
  checking = true
  clearTimeout(pollTimer)
  try {
    const old = monitor?.runs[0]
    monitor = await request('status')
    const r = monitor.runs[0],
      active = r?.status === 'running'
    $('#ping').classList.toggle('live', active)
    if (active && !r.busy && r.trigger === 'manual') await request('step', true)
    if (old?.status === 'running' && !active) {
      games = await request('games')
      notice('Обработка завершена. Сохранено игр — ' + r.done)
      if (['catalog', 'saved'].includes(tab())) catalogue()
    }
    if (tab() === 'monitor') dashboard()
  } catch {
    if (tab() === 'monitor') notice('Нет ответа сервера. Повторяем запрос…')
  } finally {
    checking = false
    pollTimer = setTimeout(
      poll,
      monitor?.runs[0]?.status === 'running' ? 1300 : tab() === 'monitor' ? 3500 : 20000,
    )
  }
}
async function render() {
  cancelModel()
  const dest = tab()
  document
    .querySelectorAll('nav a')
    .forEach((el) => el.classList.toggle('on', el.id === (isLab(dest) ? 'qa' : dest)))
  document.title =
    'Playpulse · ' + ({ monitor: 'Мониторинг', saved: 'Избранное' }[dest] || 'Каталог игр')
  if (isLab(dest)) return lab(page, dest, games, request, draw)
  if (dest === 'game') {
    window.scrollTo(0, 0)
    try {
      await detail(location.hash.slice(6))
    } catch {
      page.innerHTML =
        '<div class="empty">Не удалось открыть игру. <a href="#catalog">К каталогу</a></div>'
    }
  } else if (dest === 'monitor') {
    dashboard()
    poll()
  } else {
    previousTab = dest === 'saved' ? dest : 'catalog'
    catalogue()
    window.scrollTo(0, scrollTop)
    scrollTop = 0
  }
}
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button,a')
  if (!el) return
  const d = el.dataset
  if (el.hash?.startsWith('#game/') && tab() !== 'game') scrollTop = window.scrollY
  if (el.closest('nav') || el.classList.contains('brand')) {
    if (tab() !== 'game') {
      input.value = ''
      filter = ''
      onlyVideo = false
      scrollTop = 0
    }
    if (el.hash === location.hash) render()
  }
  if (d.save) {
    saved.has(d.save) ? saved.delete(d.save) : saved.add(d.save)
    try {
      localStorage.playpulse = JSON.stringify([...saved])
    } catch {}
    notice(saved.has(d.save) ? 'Игра в избранном' : 'Игра удалена из избранного')
    if (tab() === 'saved') catalogue()
    else {
      document
        .querySelectorAll('[data-save="' + d.save + '"]')
        .forEach((btn) => (btn.outerHTML = bookmark(byId(d.save))))
      draw()
    }
  }
  if (d.slide != null) {
    slide = Number(d.slide)
    $('.hero').outerHTML = hero()
    draw()
  }
  if (d.view) {
    view = d.view
    catalogue()
  }
  if (el.id === 'only-video') {
    onlyVideo = !onlyVideo
    amount = 30
    catalogue()
  }
  if (el.id === 'expand') {
    $('#rest').hidden = false
    el.remove()
  }
  if (el.id === 'more') {
    amount += 30
    catalogue()
  }
  if (el.id === 'reset') {
    onlyVideo = false
    filter = ''
    input.value = ''
    location.hash = 'catalog'
    render()
  }
  if (el.id === 'start') {
    el.disabled = true
    try {
      await request('run', true)
      notice('Импорт запущен')
      poll()
    } catch (err) {
      el.disabled = false
      notice(err.message)
    }
  }
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'filter') filter = e.target.value
  else if (e.target.id === 'sort') sort = e.target.value
  else return
  amount = 30
  catalogue()
})
input.addEventListener('input', () => {
  amount = 30
  scrollTop = 0
  if (!['catalog', 'saved'].includes(tab())) location.hash = 'catalog'
  else catalogue()
})
window.onkeydown = (e) => {
  if (e.key === '/' && !document.activeElement.matches('input,textarea,select')) {
    e.preventDefault()
    input.focus()
  }
  if (e.key === 'Escape' && document.activeElement === input) {
    input.value = ''
    input.dispatchEvent(new Event('input'))
    input.blur()
  }
}
window.onhashchange = render
draw()
try {
  games = await request('games')
  await render()
  poll()
} catch {
  page.innerHTML = '<div class="empty">Не удалось загрузить каталог. <a href="/">Повторить</a></div>'
}
