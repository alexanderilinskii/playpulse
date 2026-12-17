import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { collectGame, createLoader, listing } from '../src/metacritic.js'

const fetchPage = createLoader(800)
await mkdir('data/raw', { recursive: true })
async function cached(path) {
  const file = 'data/raw/' + (path.split('/')[2] || 'new') + (path.split('platform=')[1] || '') + '.html'
  try {
    return await readFile(file, 'utf8')
  } catch {}
  const html = await fetchPage(path)
  await writeFile(file, html)
  return html
}
const ids = listing(await cached('/game/'), true)
for (const slug of ids) {
  const g = await collectGame(slug, cached)
  console.log(slug, g.platforms.map((p) => p.name + ' ' + (p.checked ? p.user : '?')).join(', '))
  await writeFile('data/' + slug + '.json', JSON.stringify(g, null, 2))
}
