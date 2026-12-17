import { draft } from './planner.js'

export function evidenceFor(docs) {
  return docs.slice(0, 4).map((d, i) => ({
    id: i + 1,
    game: d.game.title,
    platform: d.platform,
    author: d.role,
    claim: d.text,
    quote: d.quote,
    topic: d.topic,
  }))
}
export function choices(record) {
  if (record.topic)
    return [
      'Сначала проверить на той же платформе и сборке, что у автора.',
      'Запросить у авторов запись экрана и последовательность действий до сбоя.',
      'Разделить обращения по версиям и сопоставить с телеметрией.',
    ]
  return record.author
    ? [
        'При выборе игры обратите внимание на этот аспект. У других игроков впечатление может отличаться.',
        'Для проверки стоит сопоставить впечатления игроков с рецензиями критиков на той же платформе.',
        'Перед выводом о текущей версии стоит сверить отзыв с датой последнего обновления.',
      ]
    : [
        'Сопоставьте версии для одной платформы.',
        'Уточните размер выборки перед сравнением.',
        'Сверьте вывод с отзывами игроков.',
      ]
}

// Decode a source, a complementary source and a useful next action from
// admissible sets. No generated URL, quote or count enters the result.
export async function synthesize(question, records, choose, progress = () => {}) {
  if (!records.length) throw Error('No evidence')
  progress('Qwen3 сопоставляет вопрос с источниками…')
  const anchor =
    records.length === 1
      ? records[0]
      : records[
          await choose({
            task: 'Select the best evidence to answer the question.',
            context: question,
            options: records,
          })
        ]
  const more = records.filter(
    (r) =>
      r !== anchor &&
      r.quote !== anchor.quote &&
      (r.topic ? anchor.topic === r.topic : r.claim !== anchor.claim),
  )
  const supplement =
    more.length < 2
      ? more[0]
      : more[
          await choose({
            task: 'Identify a complementary independent perspective on this question.',
            context: { question, anchor },
            options: more,
          })
        ]
  progress('Qwen3 составляет разбор и следующий шаг…')
  const next = await choose({
    task: 'Recommend the most useful next step given this evidence.',
    context: { question, anchor },
    options: choices(anchor),
  })
  return { ids: [anchor.id, supplement?.id].filter(Boolean), next }
}
export function compose(docs, plan) {
  const records = evidenceFor(docs)
  const selected = [...new Set(plan.ids)].map((id) => records.find((r) => r.id === id)).filter(Boolean)
  if (!selected.length) return null
  const main = selected[0]
  const observations = selected.map((r) => {
    const author = r.author === 'critics' ? 'Критик' : r.author === 'users' ? 'Игрок' : r.game
    const label = [author, r.platform].filter(Boolean).join(' · ')
    return {
      id: r.id,
      label,
      game: r.game,
      text:
        r.quote && r.topic
          ? '«' + r.quote + '»'
          : r.claim === 'Фрагмент отзыва'
            ? '«' + r.quote + '»'
            : r.claim,
    }
  })
  const game = docs[main.id - 1].game
  const test = main.topic ? draft(game, main.topic, main.platform, game.plans?.[main.topic]) : null
  const action = test
    ? test.hypothesis + ' ' + test.steps[1] + ' Метрика — ' + test.metric.toLowerCase() + '.'
    : null
  const caveat = main.topic
    ? 'Из отзывов нельзя установить причину или вероятность сбоя.'
    : selected.length === 1
      ? 'Вывод опирается на один фрагмент.'
      : selected.every((r) => r.game === main.game)
        ? 'Это отдельные мнения об одной игре.'
        : 'В примерах разные игры. Их аудитория и условия могут различаться.'
  return { observations, action, next: choices(main)[plan.next], caveat }
}

export const firstQuestion = 'Что пишут о вылетах в Stage Tour?'
// Only reuse a saved decoding if both the question and every ordered input
// (including source IDs and platforms) match byte-for-byte.
export function cachedPlan(cache, question, docs) {
  const saved = Object.hasOwn(cache, question) ? cache[question] : null
  return saved && JSON.stringify(saved.records) === JSON.stringify(evidenceFor(docs)) ? saved.plan : null
}
