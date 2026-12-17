import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync, mkdirSync } from 'node:fs'

// Expose the small subset of D1 used by the store to Node and the integration tests.
export function sqlite(filename = 'data/playpulse.sqlite') {
  if (filename !== ':memory:') mkdirSync('data', { recursive: true })
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL')
  db.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)')
  for (const file of readdirSync('drizzle')
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    if (db.prepare('SELECT 1 FROM migrations WHERE name=?').get(file)) continue
    db.exec('BEGIN IMMEDIATE')
    db.exec(readFileSync('drizzle/' + file, 'utf8'))
    db.prepare('INSERT INTO migrations VALUES(?)').run(file)
    db.exec('COMMIT')
  }
  return {
    prepare(q, ...args) {
      const stmt = db.prepare(q)
      const api = {
        bind(...params) {
          return {
            ...api,
            run: () => stmt.run(...params),
            all: () => ({ results: stmt.all(...params) }),
            first: () => stmt.get(...params) ?? null,
          }
        },
      }
      return api.bind(...args)
    },
    batch(statements) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = statements.map((s) => s.run())
        db.exec('COMMIT')
        return result
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    },
    close: () => db.close(),
  }
}
