import * as runtime from '@huggingface/transformers'
import { writeFile } from 'node:fs/promises'
import { decoder } from '../src/planner.js'
import { firstQuestion, evidenceFor, synthesize } from '../src/answer.js'
import { ask } from '../src/research.js'
import sample from '../sample/catalog.json' with { type: 'json' }
import snapshots from '../sample/surveys.json' with { type: 'json' }
import index from '../sample/analysis.json' with { type: 'json' }
import vectors from '../sample/vectors.json' with { type: 'json' }

runtime.env.cacheDir = 'data/models'
runtime.env.allowRemoteModels = process.env.OFFLINE !== '1'
const choose = await decoder(runtime, {
  dtype: 'q8',
  device: 'cpu',
  session_options: { intraOpNumThreads: 3 },
})
const games = sample.map((g) => ({ ...g, survey: snapshots[g.slug].survey }))
const revisions = Object.fromEntries(
  games.map((g) => [g.slug, { updated: g.updated, index: index[g.slug].index }]),
)
const cache = {}
for (const question of [firstQuestion, ...Object.keys(vectors)]) {
  const search = vectors[question] ? { vector: vectors[question], index: revisions } : null
  const { docs } = ask(games, question, search)
  const records = evidenceFor(docs)
  if (!records.length) continue
  const plan = await synthesize(question, records, choose)
  cache[question] = { records, plan }
  console.log(question, plan)
}
await writeFile('sample/answers.json', JSON.stringify(cache, null, 2) + '\n')
