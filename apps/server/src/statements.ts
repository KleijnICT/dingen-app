import type Database from 'better-sqlite3'

/**
 * How many prepared statements one connection keeps for reuse. The server
 * builds a few hundred distinct queries; a statement costs about 3 KB.
 */
export const STATEMENT_CACHE_SIZE = 500

/**
 * A view on a shared statement for one drizzle query. Drizzle calls `raw()`
 * on the statement it was given and expects that mode to stay; with a
 * shared statement each view keeps its own mode and sets it before reading.
 */
class StatementView {
  private rawMode = false

  constructor(private readonly stmt: Database.Statement) {}

  get reader(): boolean {
    return this.stmt.reader
  }

  raw(use = true): this {
    this.rawMode = use
    return this
  }

  run(...params: unknown[]): Database.RunResult {
    return this.stmt.run(...params)
  }

  get(...params: unknown[]): unknown {
    return this.mode().get(...params)
  }

  all(...params: unknown[]): unknown[] {
    return this.mode().all(...params)
  }

  private mode(): Database.Statement {
    // raw() throws on a statement that returns no data; get() and all() then throw a clearer error.
    return this.stmt.reader ? this.stmt.raw(this.rawMode) : this.stmt
  }
}

/**
 * The connection as drizzle sees it, with `prepare` reusing statements by
 * their SQL text (least recently used dropped first).
 *
 * Why: since better-sqlite3 13 (Node-API) a statement that is no longer
 * referenced is finalized only after control returns to the event loop, not
 * during garbage collection (WiseLibs/better-sqlite3#1535). Drizzle prepares
 * a new statement for every query, so a push of 1000 changes held on to
 * about 22 MB outside the JS heap. Reusing statements removes that growth.
 */
export function withStatementCache(
  sqlite: Database.Database,
  size = STATEMENT_CACHE_SIZE,
): Database.Database {
  const cache = new Map<string, Database.Statement>()
  const client = {
    prepare(source: string): StatementView {
      let stmt = cache.get(source)
      if (stmt) {
        cache.delete(source)
      } else {
        stmt = sqlite.prepare(source)
        if (cache.size >= size) {
          const oldest = cache.keys().next().value
          if (oldest !== undefined) cache.delete(oldest)
        }
      }
      cache.set(source, stmt)
      return new StatementView(stmt)
    },
    transaction<F extends (...args: never[]) => unknown>(fn: F) {
      return sqlite.transaction(fn)
    },
  }
  // Drizzle uses only prepare() and transaction() (drizzle-orm/better-sqlite3/session).
  return client as unknown as Database.Database
}
