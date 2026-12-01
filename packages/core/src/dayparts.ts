import { type Daypart, type Reminder, type Task, TimeOfDay } from './entities.js'

/**
 * Dayparts (plan 25, narrowed to the evening). A task with a date is either
 * planned for the day or for its evening ("This Evening"); it has no exact
 * time. Only a reminder has an exact time, and it stands on its own.
 *
 * The stored field still allows `morning` and `afternoon` (older clients
 * wrote them and the sync protocol did not change), but they read as no
 * daypart everywhere and are never written any more: see `eveningOnly`.
 *
 * The evening starts at 18:00. The suggested reminder time is 19:00 for an
 * evening task and 09:00 otherwise.
 */

/** The evening starts at this time. */
export const EVENING_FROM: TimeOfDay = '18:00'

const DAY_START: TimeOfDay = '09:00'
const EVENING_START: TimeOfDay = '19:00'

/**
 * A stored daypart as it reads: `evening` or none. `morning` and `afternoon`
 * (from older clients) read as none. Every reader goes through this, and
 * every writer writes its result.
 */
export function eveningOnly(daypart: Daypart | null | undefined): 'evening' | null {
  return daypart === 'evening' ? 'evening' : null
}

/** Whether a task is planned for the evening of its date. */
export function isEvening(task: Pick<Task, 'when' | 'daypart'>): boolean {
  return task.when.kind === 'date' && task.daypart === 'evening'
}

/** The daypart a clock time falls in: `evening` from 18:00, else none. `HH:MM` strings compare in time order. */
export function daypartOf(time: TimeOfDay): 'evening' | null {
  return time >= EVENING_FROM ? 'evening' : null
}

/** The suggested reminder time: 19:00 for the evening, else 09:00. */
export function daypartStartTime(daypart: Daypart | null): TimeOfDay {
  return eveningOnly(daypart) ? EVENING_START : DAY_START
}

const isDated = (when: unknown): boolean =>
  typeof when === 'object' && when !== null && (when as { kind?: unknown }).kind === 'date'

/**
 * Task fields from before dayparts (`evening`, `time`, plan 25) in today's
 * terms: the one conversion for imports of old export files, old MCP input
 * and the data migration of databases from 1.0.0-alpha.5 and older. (Sync
 * clients that still send them are refused since protocol 4.) `current` is the task's data as it
 * stands (absent for a new task). Fields without `evening` or `time` come back
 * as they are.
 *
 * - `evening: true` → daypart evening; `evening: false` clears an evening
 *   daypart (and sets none on a new task).
 * - A `time` → the evening daypart from 18:00 and none before it (unless
 *   `evening: true` says evening), and, when the task has no reminder and the
 *   fields set none, a reminder at that time on the day itself, so no
 *   notification gets lost.
 * - A `daypart` of `morning` or `afternoon` in the fields becomes null: they
 *   are not written any more.
 * - Without a date there is no daypart and no reminder is added.
 * - An explicit `daypart` or `reminder` in the fields wins.
 *
 * A malformed `evening` or `time` is left in, so validation rejects it.
 */
export function upgradeTaskFields(
  fields: Record<string, unknown>,
  current?: Record<string, unknown>,
): Record<string, unknown> {
  if (!('evening' in fields) && !('time' in fields)) return fields
  const { evening, time, ...out } = fields
  if (out.daypart === 'morning' || out.daypart === 'afternoon') out.daypart = null
  if (evening !== undefined && typeof evening !== 'boolean') out.evening = evening
  const parsedTime = time === null || time === undefined ? null : TimeOfDay.safeParse(time)
  if (parsedTime && !parsedTime.success) out.time = time
  const legacyTime = parsedTime?.success ? parsedTime.data : null

  const when = 'when' in fields ? fields.when : current?.when
  if (!isDated(when)) {
    if (!('daypart' in out) && (current?.daypart ?? null) !== null) out.daypart = null
    return out
  }
  if (!('daypart' in out)) {
    if (evening === true) out.daypart = 'evening'
    else if (legacyTime) {
      const daypart = daypartOf(legacyTime)
      // Only a change is written: an early time on a task without an evening says nothing.
      if (daypart !== eveningOnly(current?.daypart as Daypart | null | undefined)) {
        out.daypart = daypart
      }
    } else if (evening === false && (current === undefined || current.daypart === 'evening')) {
      out.daypart = null
    }
  }
  const hasReminder = 'reminder' in out || (current?.reminder ?? null) !== null
  if (legacyTime && !hasReminder) {
    out.reminder = { daysBefore: 0, time: legacyTime } satisfies Reminder
  }
  return out
}
