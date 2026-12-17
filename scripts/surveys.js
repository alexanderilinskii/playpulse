import { readFile, writeFile } from 'node:fs/promises'
import { scan } from '../src/signals.js'
import sample from '../sample/catalog.json' with { type: 'json' }
const output = {}
for (const { slug, updated } of sample) {
  const { reviews } = JSON.parse(await readFile('data/' + slug + '.json', 'utf8'))
  output[slug] = { at: updated, survey: scan(reviews) }
}
await writeFile('sample/surveys.json', JSON.stringify(output, null, 2) + '\n')
