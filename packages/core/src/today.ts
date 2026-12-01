import { addDays, weekdayOf } from './dates.js'
import { eveningOnly } from './dayparts.js'
import type { CalendarDate, Task } from './entities.js'

/**
 * Today's layout, shared by every client: the calendar events of the day
 * together at the top (`eventsOnDay`), then the tasks of the day, then one
 * section "This Evening" with the tasks planned for the evening. Also "Next
 * week" in the When picker, and which tasks are new in Today.
 */

/** The Monday of next week; on a Monday the one a week later, on a Sunday tomorrow. */
export function nextWeek(today: string): string {
  const daysToMonday = (8 - weekdayOf(today)) % 7 || 7
  return addDays(today, daysToMonday)
}

/** Today's tasks in two sections: the day and This Evening. */
export interface TodaySections<T> {
  /** The tasks of the day: no daypart, or a stored morning or afternoon. */
  day: T[]
  /** The tasks planned for the evening. */
  evening: T[]
}

/**
 * Today's tasks per section, each in the order given. Only a stored
 * `evening` puts a task in This Evening; `morning` and `afternoon` read as
 * none, so those tasks stand among the tasks of the day at the place their
 * Today order gives them.
 */
export function todaySections<T extends Pick<Task, 'daypart'>>(
  tasks: readonly T[],
): TodaySections<T> {
  const sections: TodaySections<T> = { day: [], evening: [] }
  for (const task of tasks) sections[eveningOnly(task.daypart) ? 'evening' : 'day'].push(task)
  return sections
}

/**
 * Today's tasks that arrived by themselves since the banner was last seen: their date came
 * after `seen` (or is today, if never seen) and was set on an earlier day. What you move to
 * Today yourself does not count. `setOn` is the day the task's `when` was last set: the
 * calendar date, on the device's clock, of the wall time of the field's sync timestamp.
 */
export function newInToday(
  tasks: Task[],
  setOn: (task: Task) => CalendarDate | null,
  today: CalendarDate,
  seen: CalendarDate | null,
): Task[] {
  const after = seen ?? addDays(today, -1)
  return tasks.filter((task) => {
    if (task.status !== 'open' || task.when.kind !== 'date') return false
    const date = task.when.date
    if (date > today || date <= after) return false
    const on = setOn(task)
    return on !== null && on < date
  })
}
