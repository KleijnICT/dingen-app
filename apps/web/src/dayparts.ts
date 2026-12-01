import {
  addDays,
  type Daypart,
  eveningOnly,
  formatDuration,
  nextWeek,
  type Task,
  totalDuration,
  type When,
} from '@dingen/core'

/**
 * Today and the evening in the web app: the When picker's choices, Today in
 * two sections (the tasks of the day, then This Evening) under the calendar
 * events of the day, and the duration totals. Only the evening is a daypart;
 * a stored morning or afternoon reads as none (`eveningOnly`). Pure
 * functions, so they can be tested without a browser.
 */

export { eveningOnly, nextWeek, type TodaySections, todaySections } from '@dingen/core'

export type WhenChoice =
  | 'inbox'
  | 'today'
  | 'evening'
  | 'tomorrow'
  | 'nextWeek'
  | 'anytime'
  | 'someday'

export interface WhenOption {
  key: WhenChoice
  when: When
  /** The daypart the choice sets; `undefined` keeps the task's own evening. */
  daypart: 'evening' | null | undefined
  active: boolean
  /** A later date keeps the picker open, so Evening can follow; the rest closes it. */
  close: boolean
}

/**
 * The choices of the When picker, in order. Today and This Evening are two
 * choices for the same day; a project has no Inbox and no evening.
 */
export function whenOptions(
  when: When,
  today: string,
  forProject = false,
  daypart: Daypart | null = null,
): WhenOption[] {
  const date = when.kind === 'date' ? when.date : null
  const isToday = date !== null && date <= today
  const evening = !forProject && eveningOnly(daypart) !== null
  const later = (key: WhenChoice, day: string): WhenOption => ({
    key,
    when: { kind: 'date', date: day },
    daypart: undefined,
    active: date === day,
    close: forProject,
  })
  const plain = (key: 'inbox' | 'anytime' | 'someday'): WhenOption => ({
    key,
    when: { kind: key },
    daypart: null,
    active: when.kind === key,
    close: true,
  })
  const todayWhen: When = { kind: 'date', date: today }
  return [
    ...(forProject ? [] : [plain('inbox')]),
    { key: 'today', when: todayWhen, daypart: null, active: isToday && !evening, close: true },
    ...(forProject
      ? []
      : [
          {
            key: 'evening',
            when: todayWhen,
            daypart: 'evening',
            active: isToday && evening,
            close: true,
          } satisfies WhenOption,
        ]),
    later('tomorrow', addDays(today, 1)),
    later('nextWeek', nextWeek(today)),
    plain('anytime'),
    plain('someday'),
  ]
}

/**
 * The fields for a When and a daypart: without a date there is no daypart,
 * and only the evening is written (a morning or afternoon becomes none).
 */
export function whenFields(when: When, daypart: Daypart | null): Record<string, unknown> {
  return { when, daypart: when.kind === 'date' ? eveningOnly(daypart) : null }
}

/**
 * Whether This Evening shows in Today: when it has a task, or while something
 * is dragged (the empty section is then a place to drop).
 */
export function showsEvening(tasks: number, dragging: boolean): boolean {
  return dragging || tasks > 0
}

/** A duration in the hour unit of the language: `1u30` in Dutch, `1h30` in English. */
export function durationText(minutes: number, locale: string): string {
  return formatDuration(minutes, locale === 'nl' ? 'u' : 'h')
}

/** The estimated time of the open tasks, as text; null when there is none. */
export function totalText(
  tasks: readonly Pick<Task, 'duration' | 'status'>[],
  locale: string,
): string | null {
  const minutes = totalDuration(tasks.filter((task) => task.status === 'open'))
  return minutes > 0 ? durationText(minutes, locale) : null
}
