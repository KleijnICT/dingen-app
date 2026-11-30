import { CHECKED_LINGER_MS, newTask, orderBetween, views } from '@dingen/core'
import { describe, expect, it } from 'vitest'
import { batchFields, createListTask, newInboxTask, withLingering } from './taskActions.js'

describe('newInboxTask', () => {
  const a0 = orderBetween(null, null)
  const a1 = orderBetween(a0, null)
  const a2 = orderBetween(a1, null)
  const first = newTask({ title: 'First', order: a0 })
  const second = newTask({ title: 'Second', order: a1 })
  const today = newTask({
    title: 'Today',
    when: { kind: 'date', date: '2026-11-16' },
    areaId: 'area-1',
    order: a2,
  })
  const doneInInbox = newTask({ title: 'Done', status: 'completed', order: a2 })

  it('makes an empty task in the Inbox', () => {
    const task = newInboxTask({ tasks: [] })
    expect(task.title).toBe('')
    expect(task.when).toEqual({ kind: 'inbox' })
    expect(task.projectId).toBeNull()
    expect(task.areaId).toBeNull()
    expect(task.tagIds).toEqual([])
  })

  it('puts it after the last open task in the Inbox, whatever else there is', () => {
    const task = newInboxTask({ tasks: [today, second, doneInInbox, first] })
    expect(task.order).toBe(orderBetween(a1, null))
  })

  it('carries the tag of the active tag filter', () => {
    expect(newInboxTask({ tasks: [] }, 'tag-1').tagIds).toEqual(['tag-1'])
    expect(newInboxTask({ tasks: [] }, null).tagIds).toEqual([])
  })
})

describe('createListTask', () => {
  const a0 = orderBetween(null, null)
  const a1 = orderBetween(a0, null)
  const a2 = orderBetween(a1, null)
  const loose = newTask({ title: 'Loose', projectId: 'p1', order: a0 })
  const underHeading = newTask({ title: 'Heading', projectId: 'p1', headingId: 'h1', order: a2 })
  const done = newTask({ title: 'Done', projectId: 'p1', status: 'completed', order: a2 })
  const created: unknown[] = []
  const engine = { create: (_: string, task: unknown) => created.push(task) } as never

  it('makes a processed task in the project, after its last loose open task', () => {
    const task = createListTask(engine, { projectId: 'p1' }, [underHeading, loose, done], 'tag-1')
    expect(task.projectId).toBe('p1')
    expect(task.areaId).toBeNull()
    expect(task.headingId).toBeNull()
    expect(task.when).toEqual({ kind: 'anytime' })
    expect(task.tagIds).toEqual(['tag-1'])
    expect(task.order).toBe(orderBetween(a0, null))
    expect(created).toContain(task)
  })

  it('makes a task in an area', () => {
    const task = createListTask(engine, { areaId: 'a1' }, [])
    expect(task.areaId).toBe('a1')
    expect(task.projectId).toBeNull()
    expect(task.order).toBe(orderBetween(null, null))
  })
})

describe('batchFields', () => {
  const a0 = orderBetween(null, null)
  const a1 = orderBetween(a0, null)
  const one = newTask({ title: 'One' })
  const two = newTask({ title: 'Two' })
  const three = newTask({ title: 'Three' })

  it('gives tasks that would share an order one after the other, in the order given', () => {
    const changes = batchFields([one, two, three], () => ({ order: a1 }))
    const orders = changes.map((c) => c.fields.order as string)
    expect(orders[0]).toBe(a1)
    expect(new Set(orders).size).toBe(3)
    expect([...orders].sort()).toEqual(orders)
  })

  it('leaves tasks without an order change alone', () => {
    const changes = batchFields([one, two, three], (task) => (task === two ? {} : { order: a0 }))
    expect(changes[1]?.fields).toEqual({})
    expect((changes[0]?.fields.order as string) < (changes[2]?.fields.order as string)).toBe(true)
  })
})

describe('withLingering', () => {
  const a = newTask({ title: 'A', order: 'a1' })
  const b = newTask({ title: 'B', order: 'a2' })
  const c = newTask({ title: 'C', order: 'a3' })
  const done = (task: typeof a) => ({
    ...task,
    status: 'completed' as const,
    completedAt: '2026-11-30T10:00:00.000Z',
  })

  it('lingers for four seconds, the same on every client', () => {
    expect(CHECKED_LINGER_MS).toBe(4000)
  })

  it('shows the list as it is when nothing lingers', () => {
    const visible = [a, c]
    expect(withLingering(visible, [a, done(b), c], new Set())).toBe(visible)
  })

  it('keeps a task that was just checked off in its place, checked', () => {
    const shown = withLingering([a, c], [a, done(b), c], new Set([b.id]))
    expect(shown.map((t) => t.title)).toEqual(['A', 'B', 'C'])
    expect(shown[1]?.status).toBe('completed')
  })

  it('shows a task once when it is reopened while it lingers', () => {
    const shown = withLingering([a, b, c], [a, b, c], new Set([b.id]))
    expect(shown.map((t) => t.title)).toEqual(['A', 'B', 'C'])
    expect(shown[1]?.status).toBe('open')
  })

  it('lets several tasks linger at once', () => {
    const shown = withLingering([b], [done(a), b, done(c)], new Set([a.id, c.id]))
    expect(shown.map((t) => t.title)).toEqual(['A', 'B', 'C'])
  })

  it('drops a lingering task that was deleted meanwhile', () => {
    const shown = withLingering([a], [a, { ...done(b), deleted: true }], new Set([b.id]))
    expect(shown.map((t) => t.title)).toEqual(['A'])
  })

  it('keeps a task reopened in the Logbook where it stood, by the given sort', () => {
    const first = { ...done(a), completedAt: '2026-11-30T12:00:00.000Z' }
    const second = { ...done(b), completedAt: '2026-11-30T11:00:00.000Z' }
    const third = { ...done(c), completedAt: '2026-11-30T10:00:00.000Z' }
    // `second` was reopened: it is no longer in the Logbook, and placed by how it was before.
    const place = (t: typeof a) => (t.id === b.id ? second : t)
    const shown = withLingering([first, third], [first, b, third], new Set([b.id]), (x, y) =>
      views.byCompletedDesc(place(x), place(y)),
    )
    expect(shown.map((t) => t.title)).toEqual(['A', 'B', 'C'])
    expect(shown[1]?.status).toBe('open')
  })
})
