import { type Change, createClock, newTask, ulid } from '@dingen/core'
import Database from 'better-sqlite3'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { openDatabase } from './db.js'
import { createPersonalSpace } from './spaces/service.js'
import { withStatementCache } from './statements.js'
import { SyncService } from './sync.js'

function memory() {
  const sqlite = new Database(':memory:')
  sqlite.exec("create table t (id integer primary key, a text); insert into t (a) values ('x')")
  const prepare = vi.spyOn(sqlite, 'prepare')
  return { sqlite, prepare }
}

describe('withStatementCache', () => {
  it('prepares a query once and reuses it', () => {
    const { sqlite, prepare } = memory()
    const db = drizzle(withStatementCache(sqlite))
    for (let i = 0; i < 100; i++) {
      expect(db.get(sql`select a from t where id = ${1}`)).toEqual({ a: 'x' })
    }
    expect(prepare).toHaveBeenCalledTimes(1)
    sqlite.close()
  })

  it('keeps the raw mode per query, not per shared statement', () => {
    const { sqlite } = memory()
    const client = withStatementCache(sqlite)
    const source = 'select a from t where id = ?'
    const rows = client.prepare(source).raw()
    const objects = client.prepare(source)
    expect(rows.get(1)).toEqual(['x'])
    expect(objects.get(1)).toEqual({ a: 'x' })
    expect(rows.all(1)).toEqual([['x']])
    expect(objects.all(1)).toEqual([{ a: 'x' }])
    sqlite.close()
  })

  it('drops the least recently used statement when full', () => {
    const { sqlite, prepare } = memory()
    const client = withStatementCache(sqlite, 2)
    client.prepare('select 1')
    client.prepare('select 2')
    client.prepare('select 1') // 1 is now the most recent
    client.prepare('select 3') // drops 2
    client.prepare('select 1')
    expect(prepare).toHaveBeenCalledTimes(3)
    client.prepare('select 2')
    expect(prepare).toHaveBeenCalledTimes(4)
    sqlite.close()
  })

  it('runs writes and transactions as before', () => {
    const { sqlite } = memory()
    const db = drizzle(withStatementCache(sqlite))
    db.transaction((tx) => {
      tx.run(sql`insert into t (a) values (${'y'})`)
      tx.run(sql`insert into t (a) values (${'z'})`)
    })
    expect(() =>
      db.transaction((tx) => {
        tx.run(sql`insert into t (a) values (${'w'})`)
        throw new Error('undo')
      }),
    ).toThrow('undo')
    expect(db.all(sql`select a from t order by id`)).toEqual([{ a: 'x' }, { a: 'y' }, { a: 'z' }])
    sqlite.close()
  })
})

describe('the server prepares a bounded number of statements', () => {
  const database = openDatabase(':memory:')
  afterAll(() => database.close())
  database.sqlite
    .prepare(
      "insert into users (id, email, password_hash, created_at) values ('u', 'u@example.com', 'x', '2026-01-01')",
    )
    .run()
  createPersonalSpace(database.db, 'u', '2026-01-01')
  const service = new SyncService(database.db)
  const clock = createClock('TEST')

  function change(title: string): Change {
    const { id, ...fields } = newTask({ title })
    return {
      id: ulid(),
      entityType: 'task',
      entityId: id,
      fields,
      ts: clock.now(),
      clientId: 'TEST',
    }
  }

  it('does not prepare a new statement per pushed change', () => {
    // Warm up: every distinct query once.
    service.push('u', [change('warm')])
    service.pullSpaces('u', {})
    const prepare = vi.spyOn(database.sqlite, 'prepare')
    for (let i = 0; i < 50; i++) {
      service.push('u', [change(`t${i}`), change(`u${i}`)])
    }
    service.pullSpaces('u', {})
    // Without the cache this was several statements per change (hundreds here).
    expect(prepare.mock.calls.length).toBeLessThan(10)
  })
})
