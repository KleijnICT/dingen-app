/**
 * Measures the memory a server process keeps while pushing changes, with and
 * without the statement cache (see src/statements.ts and
 * WiseLibs/better-sqlite3#1535). Not part of the test run:
 *
 *   node --expose-gc --import tsx apps/server/test/statement-memory.ts [cached|uncached] [changes]
 *
 * Prints RSS and heap before and after; the pushes run back to back in one
 * synchronous stretch, as a large push does.
 */
import { type Change, createClock, newTask, ulid } from '@dingen/core'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { openDatabase } from '../src/db.js'
import * as schema from '../src/schema.js'
import { createPersonalSpace } from '../src/spaces/service.js'
import { SyncService } from '../src/sync.js'

const mode = process.argv[2] ?? 'cached'
const total = Number(process.argv[3] ?? 5000)
const gc = (globalThis as { gc?: () => void }).gc
if (!gc) throw new Error('run with node --expose-gc')

const opened = openDatabase(':memory:')
opened.sqlite
  .prepare(
    "insert into users (id, email, password_hash, created_at) values ('u', 'u@example.com', 'x', '2026-01-01')",
  )
  .run()
// Uncached: drizzle straight on the connection, as before the fix.
const db = mode === 'uncached' ? drizzle(opened.sqlite, { schema }) : opened.db
createPersonalSpace(db, 'u', '2026-01-01')
const service = new SyncService(db)
const clock = createClock('MEAS')

function change(i: number): Change {
  const { id, ...fields } = newTask({ title: `task ${i}` })
  return { id: ulid(), entityType: 'task', entityId: id, fields, ts: clock.now(), clientId: 'MEAS' }
}

const mb = (n: number) => `${Math.round(n / 1048576)} MB`
function report(label: string) {
  gc?.()
  const m = process.memoryUsage()
  console.log(`${mode} ${label}: rss ${mb(m.rss)}, heap ${mb(m.heapUsed)}`)
}

// Warm up so the first queries and the JIT do not count.
for (let i = 0; i < 50; i++) service.push('u', [change(i)])
report('before')
for (let i = 0; i < total; i++) service.push('u', [change(i)])
report(`after ${total} changes`)
await new Promise((r) => setTimeout(r, 200))
report('after the event loop turned')
opened.close()
