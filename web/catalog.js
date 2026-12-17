export const short = (name) =>
  ({
    'PlayStation 5': 'PS5',
    'PlayStation 4': 'PS4',
    'Xbox Series X': 'Xbox Series X|S',
    'Nintendo Switch 2': 'Switch 2',
    'Nintendo Switch': 'Switch',
    'iOS (iPhone/iPad)': 'iOS',
  })[name] || name
export function platform(game, filter) {
  if (filter) return game.platforms.find((p) => p.slug === filter)
  return (
    game.platforms.find((p) => p.lead && p.checked && p.user != null) ||
    game.platforms.find((p) => p.lead) ||
    game.platforms.find((p) => p.meta != null) ||
    game.platforms[0]
  )
}
export const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '')
export function select(games, query, filter, sort) {
  const list = games.filter(
    (g) => norm(g.title).includes(norm(query)) && (!filter || platform(g, filter)),
  )
  const rate = (g) => platform(g, filter)?.[sort] ?? -1
  return list.sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title)
    if (sort === 'featured') {
      const priority = (g) =>
        Number(!!g.cover) * 4 + Number(platform(g, filter)?.meta != null) * 2 + Number(g.reviewCount > 0)
      return priority(b) - priority(a) || (b.released || '').localeCompare(a.released || '')
    }
    if (sort === 'new') return (b.released || '').localeCompare(a.released || '')
    return rate(b) - rate(a)
  })
}
