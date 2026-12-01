import type { Daypart, Task } from '@dingen/core'
import { describe, expect, it } from 'vitest'
import {
  durationText,
  nextWeek,
  showsEvening,
  todaySections,
  totalText,
  whenFields,
  whenOptions,
} from './dayparts.js'

// 2026-11-16 is a Monday.
const MONDAY = '2026-11-16'

describe('nextWeek', () => {
  it('is the Monday of next week', () => {
    expect(nextWeek(MONDAY)).toBe('2026-11-23')
    expect(nextWeek('2026-11-18')).toBe('2026-11-23') // Wednesday
    expect(nextWeek('2026-11-21')).toBe('2026-11-23') // Saturday
    expect(nextWeek('2026-11-22')).toBe('2026-11-23') // Sunday: tomorrow
  })

  it('crosses months and years', () => {
    expect(nextWeek('2026-12-31')).toBe('2027-01-04')
  })
})

describe('whenOptions', () => {
  const keys = (opts: ReturnType<typeof whenOptions>) => opts.map((o) => o.key)
  const active = (opts: ReturnType<typeof whenOptions>) =>
    opts.filter((o) => o.active).map((o) => o.key)
  const on = (date: string) => ({ kind: 'date', date }) as const

  it('offers Inbox, Today, This Evening, Tomorrow, Next week, Anytime and Someday', () => {
    const opts = whenOptions({ kind: 'inbox' }, MONDAY)
    expect(keys(opts)).toEqual([
      'inbox',
      'today',
      'evening',
      'tomorrow',
      'nextWeek',
      'anytime',
      'someday',
    ])
    expect(opts.find((o) => o.key === 'nextWeek')?.when).toEqual(on('2026-11-23'))
    expect(active(opts)).toEqual(['inbox'])
  })

  it('makes Today and This Evening two choices for the same day', () => {
    const opts = whenOptions({ kind: 'inbox' }, MONDAY)
    const today = opts.find((o) => o.key === 'today')
    const evening = opts.find((o) => o.key === 'evening')
    expect(today).toMatchObject({ when: on(MONDAY), daypart: null, close: true })
    expect(evening).toMatchObject({ when: on(MONDAY), daypart: 'evening', close: true })
  })

  it('has no Inbox and no evening for a project and always closes there', () => {
    const opts = whenOptions({ kind: 'anytime' }, MONDAY, true)
    expect(keys(opts)).toEqual(['today', 'tomorrow', 'nextWeek', 'anytime', 'someday'])
    expect(opts.every((o) => o.close)).toBe(true)
  })

  it('keeps the picker open after a later date, so Evening can follow', () => {
    const opts = whenOptions({ kind: 'anytime' }, MONDAY)
    expect(opts.filter((o) => !o.close).map((o) => o.key)).toEqual(['tomorrow', 'nextWeek'])
    // A later date keeps the task's own evening.
    expect(opts.find((o) => o.key === 'tomorrow')?.daypart).toBeUndefined()
  })

  it('marks the current date', () => {
    expect(active(whenOptions(on('2026-11-10'), MONDAY))).toEqual(['today'])
    expect(active(whenOptions(on('2026-11-17'), MONDAY))).toEqual(['tomorrow'])
    expect(active(whenOptions(on('2026-11-23'), MONDAY))).toEqual(['nextWeek'])
    expect(active(whenOptions(on('2026-11-25'), MONDAY))).toEqual([])
    // On a Sunday tomorrow is next week.
    expect(active(whenOptions(on('2026-11-23'), '2026-11-22'))).toEqual(['tomorrow', 'nextWeek'])
  })

  it('marks This Evening for an evening task of today, and Today for the rest', () => {
    expect(active(whenOptions(on(MONDAY), MONDAY, false, 'evening'))).toEqual(['evening'])
    expect(active(whenOptions(on('2026-11-10'), MONDAY, false, 'evening'))).toEqual(['evening'])
    expect(active(whenOptions(on(MONDAY), MONDAY, false, null))).toEqual(['today'])
    // A stored morning or afternoon reads as none.
    expect(active(whenOptions(on(MONDAY), MONDAY, false, 'morning'))).toEqual(['today'])
    expect(active(whenOptions(on(MONDAY), MONDAY, false, 'afternoon'))).toEqual(['today'])
    // An evening later this week is not This Evening.
    expect(active(whenOptions(on('2026-11-17'), MONDAY, false, 'evening'))).toEqual(['tomorrow'])
  })
})

describe('whenFields', () => {
  it('keeps the evening with a date and clears it without one', () => {
    expect(whenFields({ kind: 'date', date: MONDAY }, 'evening')).toEqual({
      when: { kind: 'date', date: MONDAY },
      daypart: 'evening',
    })
    expect(whenFields({ kind: 'someday' }, 'evening')).toEqual({
      when: { kind: 'someday' },
      daypart: null,
    })
  })

  it('never writes a morning or afternoon', () => {
    expect(whenFields({ kind: 'date', date: MONDAY }, 'afternoon')).toEqual({
      when: { kind: 'date', date: MONDAY },
      daypart: null,
    })
    expect(whenFields({ kind: 'date', date: MONDAY }, 'morning').daypart).toBeNull()
  })
})

describe('todaySections', () => {
  it('has the tasks of the day and This Evening, in the given order', () => {
    const t = (id: string, daypart: Daypart | null) => ({ id, daypart })
    const sections = todaySections([
      t('a', 'evening'),
      t('b', null),
      t('c', 'morning'),
      t('d', 'evening'),
      t('e', 'afternoon'),
    ])
    expect(sections.day.map((x) => x.id)).toEqual(['b', 'c', 'e'])
    expect(sections.evening.map((x) => x.id)).toEqual(['a', 'd'])
  })
})

describe('showsEvening', () => {
  it('shows This Evening with tasks, or while dragging', () => {
    expect(showsEvening(0, false)).toBe(false)
    expect(showsEvening(1, false)).toBe(true)
    expect(showsEvening(0, true)).toBe(true)
  })
})

describe('totals', () => {
  type T = Pick<Task, 'duration' | 'status'>
  const open = (duration: number | null): T => ({ duration, status: 'open' })

  it('uses the hour unit of the language', () => {
    expect(durationText(90, 'nl')).toBe('1u30')
    expect(durationText(90, 'en')).toBe('1h30')
    expect(durationText(15, 'nl')).toBe('15m')
  })

  it('adds up open tasks and is null at zero', () => {
    expect(totalText([open(30), open(null), open(45)], 'nl')).toBe('1u15')
    expect(totalText([open(null)], 'en')).toBeNull()
    expect(totalText([], 'en')).toBeNull()
    expect(totalText([open(60), { duration: 120, status: 'completed' }], 'en')).toBe('1h')
  })
})
