import { selectBatch, collectGame, createLoader } from './metacritic.js'
import { analyze } from './insights.js'
import { claim, complete } from './store.js'

// Same task on a hosted Worker, on a laptop and on the scheduled Linux runner.
export async function execute(job, env, load = createLoader(), sample = []) {
  try {
    if (!job.slug) return { queue: await selectBatch(new Set(job.seen), load) }
    const fresh = await collectGame(job.slug, load)
    const game = await analyze(fresh, env)
    const reference = sample.find((item) => item.slug === game.slug)
    if (reference) {
      for (const role of ['critics', 'users'])
        for (const side of ['pro', 'con']) {
          const previous = reference[role][side]
          if (
            previous?.method === 'reference' &&
            game[role][side]?.method !== 'llm' &&
            fresh.reviews[role].some(
              (r) => r.platform === previous.platform && r.text.includes(previous.quote),
            )
          ) {
            game[role][side] = previous
          }
        }
    }
    return { game }
  } catch (err) {
    console.error('Collector', job.slug || 'listing', err.name, err.message.slice(0, 160))
    return { error: err.message.startsWith('Metacritic') ? err.message : 'Источник временно недоступен' }
  }
}

export async function step(db, env, sample) {
  const job = await claim(db)
  if (!job) return false
  return complete(db, job, await execute(job, env, createLoader(), sample))
}
