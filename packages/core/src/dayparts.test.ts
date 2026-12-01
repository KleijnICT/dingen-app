import { describe, expect, it } from 'vitest'
import { buildSnapshot, moveFields } from './actions.js'
import {
  daypartOf,
  daypartStartTime,
  eveningOnly,
  isEvening,
  upgradeTaskFields,
} from './dayparts.js'
import { Task } from './entities.js'
import { newTask } from './factories.js'

const DATE = { kind: 'date', date: '2026-11-20' } as const

describe('eveningOnly', () => {
  it('reads morning and afternoon as no daypart', () => {
    expect(eveningOnly('evening')).toBe('evening')
    expect(eveningOnly('morning')).toBeNull()
    expect(eveningOnly('afternoon')).toBeNull()
    expect(eveningOnly(null)).toBeNull()
    expect(eveningOnly(undefined)).toBeNull()
  })

  it('still validates a stored morning or afternoon', () => {
    const task = newTask({ title: 'x', when: DATE })
    expect(Task.safeParse({ ...task, daypart: 'morning' }).success).toBe(true)
    expect(Task.safeParse({ ...task, daypart: 'afternoon' }).success).toBe(true)
  })
})

describe('isEvening', () => {
  it('needs a date and the evening daypart', () => {
    expect(isEvening({ when: DATE, daypart: 'evening' })).toBe(true)
    expect(isEvening({ when: DATE, daypart: 'afternoon' })).toBe(false)
    expect(isEvening({ when: DATE, daypart: null })).toBe(false)
    expect(isEvening({ when: { kind: 'anytime' }, daypart: 'evening' })).toBe(false)
  })
})

describe('daypartOf', () => {
  it('is the evening from 18:00 and none before it', () => {
    expect(daypartOf('00:00')).toBeNull()
    expect(daypartOf('07:30')).toBeNull()
    expect(daypartOf('12:00')).toBeNull()
    expect(daypartOf('17:59')).toBeNull()
    expect(daypartOf('18:00')).toBe('evening')
    expect(daypartOf('23:59')).toBe('evening')
  })
})

describe('daypartStartTime', () => {
  it('is 19:00 for the evening and 09:00 for everything else', () => {
    expect(daypartStartTime('evening')).toBe('19:00')
    expect(daypartStartTime(null)).toBe('09:00')
    expect(daypartStartTime('morning')).toBe('09:00')
    expect(daypartStartTime('afternoon')).toBe('09:00')
  })
})

describe('upgradeTaskFields (evening and time to dayparts)', () => {
  const current = (fields: Partial<Task> = {}) =>
    ({ ...newTask({ title: 'Water the plants', when: DATE, ...fields }) }) as Record<
      string,
      unknown
    >

  it('leaves fields without evening or time alone', () => {
    const fields = { title: 'x' }
    expect(upgradeTaskFields(fields, current())).toBe(fields)
  })

  it('turns evening into the evening daypart, and back off', () => {
    expect(upgradeTaskFields({ evening: true }, current())).toEqual({ daypart: 'evening' })
    expect(upgradeTaskFields({ evening: false }, current({ daypart: 'evening' }))).toEqual({
      daypart: null,
    })
  })

  it('writes nothing when evening goes off on a stored morning', () => {
    expect(upgradeTaskFields({ evening: false }, current({ daypart: 'morning' }))).toEqual({})
  })

  it('turns a time into a reminder when there was none, and into the evening from 18:00', () => {
    expect(upgradeTaskFields({ time: '14:30' }, current())).toEqual({
      reminder: { daysBefore: 0, time: '14:30' },
    })
    expect(upgradeTaskFields({ time: '19:30' }, current())).toEqual({
      daypart: 'evening',
      reminder: { daysBefore: 0, time: '19:30' },
    })
  })

  it('takes the evening off when the time is earlier', () => {
    expect(upgradeTaskFields({ time: '10:00' }, current({ daypart: 'evening' }))).toEqual({
      daypart: null,
      reminder: { daysBefore: 0, time: '10:00' },
    })
  })

  it('stores a morning or afternoon that comes along as none', () => {
    expect(upgradeTaskFields({ evening: false, daypart: 'afternoon' }, current())).toEqual({
      daypart: null,
    })
  })

  it('does not add a reminder when the task has one or the change sets one', () => {
    const reminder = { daysBefore: 1, time: '20:00' }
    expect(upgradeTaskFields({ time: '08:00' }, current({ reminder }))).toEqual({})
    expect(upgradeTaskFields({ time: '08:00', reminder: null }, current())).toEqual({
      reminder: null,
    })
  })

  it('lets evening win over the daypart of a time', () => {
    expect(upgradeTaskFields({ evening: true, time: '10:00' }, current())).toEqual({
      daypart: 'evening',
      reminder: { daysBefore: 0, time: '10:00' },
    })
  })

  it('converts a new task from an old client (all fields)', () => {
    const { daypart: _d, duration: _u, ...rest } = newTask({ title: 'New', when: DATE })
    const old = { ...rest, evening: true, time: '19:30' }
    const fields = upgradeTaskFields(old, undefined)
    expect(fields).not.toHaveProperty('evening')
    expect(fields).not.toHaveProperty('time')
    expect(Task.strict().safeParse(fields).success).toBe(true)
    expect(fields).toMatchObject({ daypart: 'evening', reminder: null })
  })

  it('a new task without a date gets no daypart and no reminder', () => {
    const fields = upgradeTaskFields(
      { title: 'x', when: { kind: 'inbox' }, evening: false, time: null, reminder: null },
      undefined,
    )
    expect(fields).toEqual({ title: 'x', when: { kind: 'inbox' }, reminder: null })
  })

  it('clears the daypart when an old client moves the task off its date', () => {
    expect(
      upgradeTaskFields(
        { when: { kind: 'someday' }, evening: false },
        current({ daypart: 'morning' }),
      ),
    ).toEqual({ when: { kind: 'someday' }, daypart: null })
  })

  it('leaves a malformed evening or time in, so validation rejects it', () => {
    expect(upgradeTaskFields({ time: '25:00' }, current())).toEqual({ time: '25:00' })
    expect(upgradeTaskFields({ evening: 'yes' }, current())).toEqual({ evening: 'yes' })
  })
})

describe('moveFields with a daypart', () => {
  const ws = (tasks: Task[]) =>
    buildSnapshot('2026-11-20', {
      tasks,
      projects: [],
      areas: [],
      headings: [],
      tags: [],
      checklist: [],
    })

  it('sets the evening, keeps it when none is given, and clears it without a date', () => {
    const task = newTask({ title: 'x', when: DATE, daypart: 'evening' })
    expect(moveFields(ws([task]), task, { kind: 'when', when: DATE, daypart: null })).toEqual({
      when: DATE,
      daypart: null,
    })
    expect(moveFields(ws([task]), task, { kind: 'when', when: DATE })).toEqual({})
    const other = { kind: 'date', date: '2026-11-21' } as const
    expect(moveFields(ws([task]), task, { kind: 'when', when: other })).toEqual({
      when: other,
      daypart: 'evening',
    })
    expect(
      moveFields(ws([task]), task, { kind: 'when', when: { kind: 'anytime' }, daypart: 'evening' }),
    ).toEqual({ when: { kind: 'anytime' }, daypart: null })
  })

  it('reads a stored morning as none and never writes it again', () => {
    const task = newTask({ title: 'x', when: DATE, daypart: 'morning' })
    // Already "no daypart": nothing to do.
    expect(moveFields(ws([task]), task, { kind: 'when', when: DATE, daypart: null })).toEqual({})
    expect(moveFields(ws([task]), task, { kind: 'when', when: DATE, daypart: 'evening' })).toEqual({
      when: DATE,
      daypart: 'evening',
    })
    const other = { kind: 'date', date: '2026-11-21' } as const
    expect(moveFields(ws([task]), task, { kind: 'when', when: other })).toEqual({
      when: other,
      daypart: null,
    })
    // A target that still names the afternoon lands as none.
    expect(
      moveFields(ws([task]), task, { kind: 'when', when: other, daypart: 'afternoon' }),
    ).toEqual({ when: other, daypart: null })
  })
})
