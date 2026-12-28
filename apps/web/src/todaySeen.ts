import { type CalendarDate, parseTimestamp, type Task, toCalendarDate } from '@dingen/core'
import { useSyncExternalStore } from 'react'
import { api, type User } from './api.js'
import type { SyncEngine } from './store/engine.js'

/**
 * Today's "new tasks" banner: tasks that came into Today by themselves, because
 * the date they were planned for arrived. OK marks them seen for that day; the day lives on
 * the account, so every device knows.
 */

let seenOn: string | null = null
let userId: string | null = null
const listeners = new Set<() => void>()

function set(value: string | null) {
  if (value === seenOn) return
  seenOn = value
  for (const l of listeners) l()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The later of two days; null counts as never. */
export function laterDay(a: string | null, b: string | null): string | null {
  if (a === null) return b
  if (b === null) return a
  return a > b ? a : b
}

/**
 * What this device keeps per account (api.md §3.4): the day it dismissed the banner, and
 * whether the account still has to hear it. It lasts over a reload, so an OK given offline
 * holds and is sent as soon as the server can be reached.
 */
interface Stored {
  day: string
  pending: boolean
}

const key = (id: string) => `dingen.todaySeen.${id}`

function readStored(): Stored | null {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(key(userId))
    const value = raw ? (JSON.parse(raw) as Partial<Stored>) : null
    return typeof value?.day === 'string'
      ? { day: value.day, pending: value.pending === true }
      : null
  } catch {
    return null
  }
}

function writeStored(value: Stored | null): void {
  if (!userId) return
  try {
    if (value) localStorage.setItem(key(userId), JSON.stringify(value))
    else localStorage.removeItem(key(userId))
  } catch {
    // No storage (private mode): the day only lasts while the app is open.
  }
}

/** The account says `day`: keep the later one, and stop sending when the account has caught up. */
function fromAccount(day: string | null): void {
  const stored = readStored()
  if (stored?.pending && day !== null && day >= stored.day) writeStored(null)
  set(laterDay(day, stored?.day ?? null))
}

let sending: Promise<void> | null = null

/** Sends a dismissal the account has not heard yet; once at a time, silent when offline. */
function flush(): Promise<void> {
  if (sending) return sending
  const stored = readStored()
  if (!stored?.pending) return Promise.resolve()
  sending = api
    .post<{ ok: true; todaySeenOn?: string | null }>('/api/auth/today-seen', { date: stored.day })
    .then((res) => {
      const now = readStored()
      // Another OK on a later day may have come in while this one was on its way.
      if (now && now.day === stored.day) writeStored(null)
      if (res.todaySeenOn !== undefined) set(laterDay(res.todaySeenOn, readStored()?.day ?? null))
    })
    .catch(() => {
      // Offline or the server is away: it stays pending and goes with the next try.
    })
    .finally(() => {
      sending = null
    })
  return sending
}

export function initTodaySeen(user: User): void {
  userId = user.id
  fromAccount(user.todaySeenOn ?? null)
  void flush()
}

export function useTodaySeen(): string | null {
  return useSyncExternalStore(subscribe, () => seenOn)
}

/** OK on the banner: seen today, here at once, kept on this device, and sent to the account. */
export async function markTodaySeen(today: CalendarDate): Promise<void> {
  const day = laterDay(today, seenOn) ?? today
  set(day)
  writeStored({ day, pending: true })
  await flush()
}

/**
 * Picks up an OK given on another device (the app comes back into view) and sends one given
 * here while offline (the connection is back).
 */
export async function refreshTodaySeen(): Promise<void> {
  try {
    const { user } = await api.get<{ user: User }>('/api/auth/me')
    fromAccount(user.todaySeenOn ?? null)
  } catch {
    // Keep what we have.
  }
  await flush()
}

/** The day a task's When was last set, from the sync timestamp of that field. */
export function whenSetOn(engine: SyncEngine, task: Task): CalendarDate | null {
  const ts = engine.records.get(`task:${task.id}`)?.fieldTs.when
  return ts ? toCalendarDate(new Date(parseTimestamp(ts).wall)) : null
}

export { newInToday } from '@dingen/core'
