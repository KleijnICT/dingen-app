import {
  buildSnapshot,
  deleteTasks,
  type Entity,
  type EntityType,
  newProject,
  newTask,
  type Task,
  toggleTasks,
  type Writer,
} from '@dingen/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { isUndoKey } from './components/UndoNotice.js'
import { BAR_ORDER, barLayout, barSlots, OVERFLOW_ORDER } from './selectionBar.js'
import { commitTask, moveTasks, whenFields } from './taskActions.js'
import {
  bulkAction,
  currentNotice,
  dismissNotice,
  type Readable,
  recordWrites,
  undoLatest,
} from './undo.js'

const today = '2026-12-13'

/** A replica in memory: records by type and id, deleted ones kept, as the sync engine does. */
function replica(initial: { tasks?: Task[]; projects?: Entity[] }) {
  const records = new Map<string, Record<string, unknown>>()
  const key = (type: EntityType, id: string) => `${type}:${id}`
  for (const t of initial.tasks ?? []) records.set(key('task', t.id), { ...t })
  for (const p of initial.projects ?? []) records.set(key('project', p.id), { ...p })
  const engine: Writer & Readable = {
    create(type, entity) {
      records.set(key(type, entity.id), structuredClone({ ...entity }))
    },
    mutate(type, id, fields) {
      records.set(key(type, id), { ...records.get(key(type, id)), ...structuredClone(fields) })
    },
    current: (type, id) => records.get(key(type, id)),
  }
  const all = (type: EntityType) =>
    [...records.entries()].filter(([k]) => k.startsWith(`${type}:`)).map(([, v]) => v)
  return {
    engine,
    /** Every task, the deleted ones too. */
    tasks: () => all('task') as unknown as Task[],
    task: (id: string) => records.get(key('task', id)) as unknown as Task,
    snapshot: () =>
      buildSnapshot(today, {
        tasks: (all('task') as unknown as Task[]).filter((t) => !t.deleted),
        projects: all('project').filter((p) => !p.deleted) as never[],
        areas: [],
        headings: [],
        tags: [],
        checklist: [],
      }),
  }
}

function series() {
  const template = newTask({
    title: 'Water the plants',
    when: { kind: 'anytime' },
    daypart: 'evening',
    reminder: { daysBefore: 0, time: '19:00' },
    repeat: {
      unit: 'day',
      every: 1,
      basis: 'schedule',
      weekdays: [],
      start: '2026-12-01',
      until: null,
      deadlineDays: null,
    },
  })
  const instance = newTask({
    title: 'Water the plants',
    when: { kind: 'date', date: today },
    daypart: 'evening',
    reminder: { daysBefore: 0, time: '19:00' },
    templateId: template.id,
  })
  return { template, instance }
}

beforeEach(() => dismissNotice())

describe('undoing an action on a selection', () => {
  it('puts back completed tasks and takes the next instance of a series away', () => {
    const { template, instance } = series()
    const plain = newTask({ title: 'Call the plumber', when: { kind: 'date', date: today } })
    const r = replica({ tasks: [template, instance, plain] })
    const before = structuredClone(r.tasks())

    bulkAction(r.engine, 'completed', 2, (w) => toggleTasks(w, r.snapshot(), [instance, plain]))
    expect(r.task(instance.id).status).toBe('completed')
    expect(r.task(plain.id).status).toBe('completed')
    const next = r.tasks().find((t) => t.templateId === template.id && t.id !== instance.id)
    expect(next?.deleted).toBe(false)
    expect(currentNotice()).toMatchObject({ kind: 'completed', count: 2 })

    undoLatest()
    expect(currentNotice()).toBeNull()
    for (const t of before) expect(r.task(t.id)).toEqual(t)
    // The next instance is gone again (a tombstone, as the protocol keeps them).
    expect(r.task(next?.id as string).deleted).toBe(true)
  })

  it('brings deleted tasks back as they were', () => {
    const a = newTask({ title: 'A', when: { kind: 'someday' } })
    const b = newTask({ title: 'B', when: { kind: 'anytime' } })
    const r = replica({ tasks: [a, b] })
    bulkAction(r.engine, 'deleted', 2, (w) => deleteTasks(w, r.snapshot(), [a, b]))
    expect(r.task(a.id).deleted).toBe(true)
    undoLatest()
    expect(r.task(a.id)).toEqual(a)
    expect(r.task(b.id)).toEqual(b)
  })

  it('moves the series back with the instance it moved', () => {
    const { template, instance } = series()
    const other = newTask({ title: 'Other', when: { kind: 'anytime' } })
    const project = newProject({ title: 'Garden' })
    const r = replica({ tasks: [template, instance, other], projects: [project] })
    const target = { kind: 'project' as const, projectId: project.id }
    bulkAction(r.engine, 'moved', 2, (w) => moveTasks(w, r.snapshot(), [instance, other], target))
    expect(r.task(template.id).projectId).toBe(project.id)
    undoLatest()
    expect(r.task(template.id)).toEqual(template)
    expect(r.task(instance.id)).toEqual(instance)
    expect(r.task(other.id)).toEqual(other)
  })

  it('puts back the date, the evening and the reminder', () => {
    const { template, instance } = series()
    const other = newTask({ title: 'Other', when: { kind: 'date', date: today } })
    const r = replica({ tasks: [template, instance, other] })
    bulkAction(r.engine, 'rescheduled', 2, (w) => {
      const ws = r.snapshot()
      for (const x of [instance, other]) commitTask(w, ws, x, whenFields({ kind: 'someday' }, null))
    })
    expect(r.task(instance.id)).toMatchObject({ when: { kind: 'someday' }, daypart: null })
    undoLatest()
    expect(r.task(instance.id)).toEqual(instance)
    expect(r.task(template.id)).toEqual(template)
    expect(r.task(other.id)).toEqual(other)
  })

  it('shows no notice for one task, or when nothing changed', () => {
    const a = newTask({ title: 'A' })
    const r = replica({ tasks: [a] })
    bulkAction(r.engine, 'completed', 1, (w) => toggleTasks(w, r.snapshot(), [a]))
    expect(r.task(a.id).status).toBe('completed')
    expect(currentNotice()).toBeNull()
    bulkAction(r.engine, 'moved', 3, () => {})
    expect(currentNotice()).toBeNull()
  })

  it('keeps only the latest action; closing one leaves a newer one alone', () => {
    const a = newTask({ title: 'A', when: { kind: 'anytime' } })
    const b = newTask({ title: 'B', when: { kind: 'anytime' } })
    const r = replica({ tasks: [a, b] })
    bulkAction(r.engine, 'rescheduled', 2, (w) => {
      for (const x of [a, b]) w.mutate('task', x.id, { when: { kind: 'someday' } })
    })
    const first = currentNotice()
    bulkAction(r.engine, 'deleted', 2, (w) => deleteTasks(w, r.snapshot(), [a, b]))
    dismissNotice(first?.id)
    expect(currentNotice()?.kind).toBe('deleted')
    undoLatest()
    // Only the delete is undone; the earlier change stays.
    expect(r.task(a.id)).toMatchObject({ deleted: false, when: { kind: 'someday' } })
  })

  it('records the value before the first write of a field, not a later one', () => {
    const a = newTask({ title: 'A', when: { kind: 'anytime' } })
    const r = replica({ tasks: [a] })
    const rec = recordWrites(r.engine)
    rec.writer.mutate('task', a.id, { title: 'B' })
    rec.writer.mutate('task', a.id, { title: 'C' })
    rec.undo()
    expect(r.task(a.id).title).toBe('A')
  })
})

describe('the selection bar', () => {
  const all = [...BAR_ORDER]

  it('has one order, with Complete apart and When never into ⋮', () => {
    expect(BAR_ORDER).toEqual(['when', 'move', 'tags', 'assign', 'delete'])
    expect(OVERFLOW_ORDER).toEqual(['assign', 'tags', 'move', 'delete'])
    expect(OVERFLOW_ORDER).not.toContain('when')
  })

  it('shows everything when it fits', () => {
    expect(barLayout(all, 5)).toEqual({ shown: all, more: [] })
    expect(barLayout(all, Number.POSITIVE_INFINITY).more).toEqual([])
  })

  it('puts buttons into ⋮ in the fixed order, keeping the bar order', () => {
    expect(barLayout(all, 4)).toEqual({
      shown: ['when', 'move', 'delete'],
      more: ['tags', 'assign'],
    })
    expect(barLayout(all, 3)).toEqual({
      shown: ['when', 'delete'],
      more: ['move', 'tags', 'assign'],
    })
    expect(barLayout(all, 1)).toEqual({
      shown: ['when'],
      more: ['move', 'tags', 'assign', 'delete'],
    })
  })

  it('without Assign the others keep their order', () => {
    const present = all.filter((b) => b !== 'assign')
    expect(barLayout(present, 4)).toEqual({ shown: present, more: [] })
    expect(barLayout(present, 3)).toEqual({ shown: ['when', 'delete'], more: ['move', 'tags'] })
  })

  it('counts its places from the width', () => {
    expect(barSlots(360, 44 + 16 + 90, 44)).toBe(4)
    expect(barSlots(0, 100, 44)).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('the undo key', () => {
  const key = (
    k: string,
    mods: Partial<Record<'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey', boolean>>,
  ) => ({
    key: k,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
  })
  it('is ⌘Z or Ctrl+Z, not with Shift', () => {
    expect(isUndoKey(key('z', { metaKey: true }))).toBe(true)
    expect(isUndoKey(key('Z', { ctrlKey: true }))).toBe(true)
    expect(isUndoKey(key('z', { metaKey: true, shiftKey: true }))).toBe(false)
    expect(isUndoKey(key('z', {}))).toBe(false)
  })
})
