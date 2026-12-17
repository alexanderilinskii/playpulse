import * as runtime from '@huggingface/transformers'
import { readFile, writeFile } from 'node:fs/promises'
import { analyzeEvidence, decoder, encoder } from '../src/planner.js'
import { examples, validAnalysis } from '../src/intelligence.js'
import sample from '../sample/catalog.json' with { type: 'json' }
import snapshots from '../sample/surveys.json' with { type: 'json' }

runtime.env.cacheDir = 'data/models'
runtime.env.allowLocalModels = process.env.OFFLINE === '1'
runtime.env.allowRemoteModels = process.env.OFFLINE !== '1'
const options = {
  dtype: 'q8',
  device: 'cpu',
  session_options: { intraOpNumThreads: 3, interOpNumThreads: 1 },
}
const seed = process.argv.includes('--sample')
const games = seed
  ? sample.map((g) => ({ ...g, survey: snapshots[g.slug]?.survey }))
  : JSON.parse(await readFile('data/pending.json', 'utf8'))
if (!games.length) process.exit(0)
const embed = await encoder(runtime, options)
const choose = await decoder(runtime, options)
const items = {}
for (const g of games) {
  const ai = await analyzeEvidence(g, embed, choose)
  if (!validAnalysis(g, ai)) throw Error('Invalid analysis for ' + g.slug)
  console.log(g.slug, ai.index.length, 'sources', Object.keys(ai.plans).length, 'test plans')
  items[g.slug] = ai
  if (!seed) await writeFile('data/analysis.json', JSON.stringify(items))
}
if (seed) {
  const queries = {}
  for (const q of examples) queries[q] = await embed(q)
  await writeFile('sample/vectors.json', JSON.stringify(queries, null, 2) + '\n')
  await writeFile('sample/analysis.json', JSON.stringify(items, null, 2) + '\n')
}
