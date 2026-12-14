import { describe, expect, it } from 'vitest'
import {
  buildSnapshot,
  cancelTask,
  convertTaskToProject,
  deleteHeading,
  deleteTasks,
  duplicateOf,
  duplicateTask,
  moveFields,
  toggleTask,
  toggleTasks,
  type Writer,
} from './actions.js'
import { ChecklistItem, type Entity, type EntityType, Project, Task } from './entities.js'
import { newChecklistItem, newHeading, newProject, newTask } from './factories.js'
import { createClock } from './hlc.js'
import { ulid } from './ids.js'
import { compareOrder, orderBetween } from './order.js'
import { applyChange, type EntityRecord, isDeleted, recordKey } from './sync.js'
import * as views from './views.js'

const today = '2026-11-13'

function snapshot(tasks: Task[], checklist = [] as ReturnType<typeof newChecklistItem>[]) {
  return buildSnapshot(today, {
    tasks,
    projects: [],
    areas: [],
    headings: [],
    tags: [],
    checklist,
  })
}

describe('duplicate', () => {
  const a = orderBetween(null, null)
  const c = orderBetween(a, null)
  const original = newTask({
    title: 'Plan trip',
    notes: 'Book the train',
    when: { kind: 'date', date: today },
    daypart: 'evening',
    duration: 30,
    reminder: { daysBefore: 0, time: '09:30' },
    deadline: '2026-11-20',
    tagIds: ['tag1'],
    projectId: 'p1',
    headingId: 'h1',
    status: 'completed',
    completedAt: '2026-11-13T08:00:00.000Z',
    templateId: 'tpl',
    assigneeId: 'agent:x',
    order: a,
  })
  const next = newTask({ title: 'Next', order: c })

  it('copies the content and place, but not completion, repetition or assignee', () => {
    const { task } = duplicateOf(snapshot([original, next]), original)
    expect(task.id).not.toBe(original.id)
    expect(task).toMatchObject({
      title: 'Plan trip',
      notes: 'Book the train',
      when: { kind: 'date', date: today },
      daypart: 'evening',
      duration: 30,
      reminder: { daysBefore: 0, time: '09:30' },
      deadline: '2026-11-20',
      tagIds: ['tag1'],
      projectId: 'p1',
      headingId: 'h1',
      status: 'open',
      completedAt: null,
      templateId: null,
      repeat: null,
      assigneeId: null,
      deleted: false,
    })
    expect(task.tagIds).not.toBe(original.tagIds)
  })

  it('sorts right below the original', () => {
    const { task } = duplicateOf(snapshot([next, original]), original)
    const sorted = [original, next, task].sort(views.byOrder).map((t) => t.title)
    expect(sorted).toEqual(['Plan trip', 'Plan trip', 'Next'])
    expect(compareOrder(task.order, original.order)).toBe(1)
    expect(compareOrder(task.order, next.order)).toBe(-1)
    // The last task in the list: the copy goes after it.
    expect(duplicateOf(snapshot([original]), original).task.order > original.order).toBe(true)
  })

  it('keeps its place in Today when the original has one', () => {
    const t1 = orderBetween(null, null)
    const t2 = orderBetween(t1, null)
    const first = { ...original, todayOrder: t1 }
    const second = newTask({ title: 'Second', order: orderBetween(null, a), todayOrder: t2 })
    const { task } = duplicateOf(snapshot([first, second]), first)
    const ids = [second, first, task].sort(views.byTodayOrder).map((t) => t.id)
    expect(ids).toEqual([first.id, task.id, second.id])
    expect(duplicateOf(snapshot([original]), original).task.todayOrder).toBeNull()
  })

  it('copies the checklist with every item open', () => {
    const items = [
      newChecklistItem({ title: 'Tickets', taskId: original.id, done: true, order: a }),
      newChecklistItem({ title: 'Hotel', taskId: original.id, order: c }),
    ]
    const written: [EntityType, Entity][] = []
    const w: Writer = {
      create: (type, entity) => written.push([type, entity]),
      mutate: () => {},
    }
    const copy = duplicateTask(w, snapshot([original], items), original)
    expect(written.map(([type]) => type)).toEqual(['task', 'checklistItem', 'checklistItem'])
    const copied = written.slice(1).map(([, e]) => e) as typeof items
    expect(copied.map((i) => [i.title, i.done, i.taskId])).toEqual([
      ['Tickets', false, copy.id],
      ['Hotel', false, copy.id],
    ])
    expect(copied[0]?.id).not.toBe(items[0]?.id)
  })
})

describe('delete a heading', () => {
  it('keeps its tasks in the project without a heading, done ones and templates too', () => {
    const heading = newHeading({ title: 'Buy', projectId: 'p1', order: orderBetween(null, null) })
    const other = newHeading({ title: 'Build', projectId: 'p1', order: orderBetween(null, null) })
    const order = orderBetween(null, null)
    const inIt = (title: string, extra: Partial<Task> = {}) =>
      newTask({ title, projectId: 'p1', headingId: heading.id, order, ...extra })
    const open = inIt('Open')
    const done = inIt('Done', { status: 'completed', completedAt: '2026-11-12T08:00:00.000Z' })
    const gone = inIt('Gone', { deleted: true })
    const elsewhere = newTask({ title: 'Other', projectId: 'p1', headingId: other.id, order })
    const writes: [EntityType, string, Record<string, unknown>][] = []
    const writer: Writer = {
      create: () => {},
      mutate: (type, id, fields) => writes.push([type, id, fields]),
    }
    deleteHeading(writer, { tasks: [open, done, gone, elsewhere] }, heading)
    expect(writes).toEqual([
      ['task', open.id, { headingId: null }],
      ['task', done.id, { headingId: null }],
      ['heading', heading.id, { deleted: true }],
    ])
  })
})

describe('convert a task to a project', () => {
  const a = orderBetween(null, null)
  const b = orderBetween(a, null)
  const c = orderBetween(b, null)
  const AREA = ulid()
  const OTHER_AREA = ulid()
  const TAGS = [ulid(), ulid()]
  const project = newProject({ title: 'Home', areaId: AREA, order: a })
  const task = newTask({
    title: 'Move house',
    notes: 'Before spring',
    projectId: project.id,
    when: { kind: 'date', date: today },
    daypart: 'morning',
    duration: 45,
    reminder: { daysBefore: 0, time: '08:00' },
    deadline: '2026-12-01',
    tagIds: TAGS,
    assigneeId: 'agent:x',
  })
  const items = [
    newChecklistItem({ title: 'Boxes', taskId: task.id, done: true, order: a }),
    newChecklistItem({ title: 'Movers', taskId: task.id, order: b }),
    newChecklistItem({ title: 'New address', taskId: task.id, order: c }),
  ] as const
  // Out of order on purpose: the snapshot sorts the checklist.
  const ws = buildSnapshot(today, {
    tasks: [task],
    projects: [project],
    areas: [],
    headings: [],
    tags: [],
    checklist: [items[2], items[0], items[1]],
  })

  function convert(snap = ws, t = task) {
    const created: [EntityType, Entity][] = []
    const mutated: [EntityType, string, Record<string, unknown>][] = []
    const w: Writer = {
      create: (type, entity) => created.push([type, entity]),
      mutate: (type, id, fields) => mutated.push([type, id, fields]),
    }
    const result = convertTaskToProject(w, snap, t)
    return { result, created, mutated }
  }

  it("takes the task's content and the area of its project, not what only tasks have", () => {
    const { result, created } = convert()
    expect(created[0]).toEqual(['project', result])
    expect(result).toMatchObject({
      title: 'Move house',
      notes: 'Before spring',
      areaId: AREA,
      status: 'open',
      when: { kind: 'date', date: today },
      deadline: '2026-12-01',
      tagIds: TAGS,
    })
    expect(result.tagIds).not.toBe(task.tagIds)
    expect(Object.keys(result)).not.toContain('daypart')
    // Below the other projects in the area.
    expect(compareOrder(result.order, project.order)).toBe(1)
  })

  it('turns the checklist into tasks in order, ticked items completed', () => {
    const { result, created } = convert()
    expect(created.slice(1).map(([type]) => type)).toEqual(['task', 'task', 'task'])
    const tasks = created.slice(1).map(([, e]) => e as Task)
    expect([...tasks].sort(views.byOrder).map((t) => [t.title, t.status])).toEqual([
      ['Boxes', 'completed'],
      ['Movers', 'open'],
      ['New address', 'open'],
    ])
    for (const t of tasks) {
      expect(t).toMatchObject({ projectId: result.id, areaId: null, when: { kind: 'anytime' } })
      expect(t.completedAt === null).toBe(t.status === 'open')
      expect(Task.safeParse(t).success).toBe(true)
    }
    expect(Project.safeParse(result).success).toBe(true)
  })

  it('deletes the original task', () => {
    const { mutated } = convert()
    expect(mutated).toEqual([['task', task.id, { deleted: true }]])
  })

  it('makes an Inbox task an Anytime project without an area', () => {
    const inboxTask = newTask({ title: 'Plan party' })
    const { result, created } = convert(snapshot([inboxTask]), inboxTask)
    expect(result).toMatchObject({ when: { kind: 'anytime' }, areaId: null, deadline: null })
    expect(created).toHaveLength(1)
  })

  it("keeps a loose task's area and someday", () => {
    const loose = newTask({ title: 'Learn piano', areaId: OTHER_AREA, when: { kind: 'someday' } })
    const { result } = convert(snapshot([loose]), loose)
    expect(result).toMatchObject({ areaId: OTHER_AREA, when: { kind: 'someday' } })
  })

  it('refuses the template of a repeating task', () => {
    const template = newTask({
      title: 'Weekly',
      repeat: {
        unit: 'week',
        every: 1,
        basis: 'schedule',
        weekdays: [],
        start: today,
        until: null,
        deadlineDays: null,
      },
    })
    expect(() => convert(snapshot([template]), template)).toThrow()
  })
})

describe('move fields and the Inbox', () => {
  const ws = snapshot([])

  it('a list makes an Inbox task Anytime', () => {
    const task = newTask({ title: 't' })
    expect(moveFields(ws, task, { kind: 'area', areaId: 'a' })).toMatchObject({
      areaId: 'a',
      when: { kind: 'anytime' },
    })
  })

  it('a date alone keeps the task without a list', () => {
    const task = newTask({ title: 't' })
    const fields = moveFields(ws, task, { kind: 'when', when: { kind: 'date', date: today } })
    expect(fields).toEqual({ when: { kind: 'date', date: today }, daypart: null })
  })

  it('back to the Inbox drops the list too', () => {
    const task = newTask({ title: 't', when: { kind: 'anytime' }, areaId: 'a' })
    expect(moveFields(ws, task, { kind: 'when', when: { kind: 'inbox' } })).toEqual({
      when: { kind: 'inbox' },
      daypart: null,
      projectId: null,
      areaId: null,
      headingId: null,
    })
    const inInbox = newTask({ title: 't' })
    expect(moveFields(ws, inInbox, { kind: 'when', when: { kind: 'inbox' } })).toEqual({})
  })
})

describe('check off, undo, check off again', () => {
  /** A small world: the writes of an action are applied, so the next action sees them. */
  function world(initial: Task[]) {
    let tasks = initial
    const writer: Writer = {
      create(type, entity) {
        if (type === 'task') tasks = [...tasks, entity as Task]
      },
      mutate(type, id, fields) {
        if (type === 'task') tasks = tasks.map((t) => (t.id === id ? { ...t, ...fields } : t))
      },
    }
    return {
      toggle(id: string, on = today) {
        const ws = buildSnapshot(on, {
          tasks,
          projects: [],
          areas: [],
          headings: [],
          tags: [],
          checklist: [],
        })
        const task = tasks.find((t) => t.id === id)
        if (!task) throw new Error('no such task')
        toggleTask(writer, ws, task)
      },
      get tasks() {
        return tasks
      },
      get: (id: string) => tasks.find((t) => t.id === id),
    }
  }

  it('a plain task reopens as it was: same list, same place', () => {
    const task = newTask({
      title: 'Call the plumber',
      when: { kind: 'date', date: today },
      projectId: 'p1',
      headingId: 'h1',
      order: 'a5',
      todayOrder: 'a2',
    })
    const w = world([task])
    w.toggle(task.id)
    expect(w.get(task.id)?.status).toBe('completed')
    expect(views.logbook(w.tasks).map((t) => t.id)).toEqual([task.id])
    w.toggle(task.id)
    expect(w.get(task.id)).toEqual(task)
    expect(views.logbook(w.tasks)).toEqual([])
    expect(views.today(w.tasks, today).map((t) => t.id)).toEqual([task.id])
  })

  it('a canceled task reopens from the Logbook', () => {
    const task = newTask({
      title: 'Skip',
      when: { kind: 'anytime' },
      areaId: 'a1',
      status: 'canceled',
      completedAt: '2026-11-10T10:00:00.000Z',
    })
    const w = world([task])
    w.toggle(task.id)
    expect(w.get(task.id)).toMatchObject({ status: 'open', completedAt: null, areaId: 'a1' })
    expect(views.anytime(w.tasks, today).map((t) => t.id)).toEqual([task.id])
  })

  const repeating = (basis: 'schedule' | 'completion') => {
    const template = newTask({
      title: 'Water the plants',
      when: { kind: 'anytime' },
      repeat: {
        unit: 'day',
        every: 1,
        basis,
        weekdays: [],
        start: '2026-11-01',
        until: null,
        deadlineDays: null,
      },
    })
    const instance = newTask({
      title: 'Water the plants',
      when: { kind: 'date', date: today },
      templateId: template.id,
    })
    return { template, instance }
  }
  const instancesOf = (tasks: Task[], templateId: string) =>
    tasks.filter((t) => t.templateId === templateId)

  for (const basis of ['schedule', 'completion'] as const) {
    it(`an instance (${basis}): undo and redo leave one next instance, not two`, () => {
      const { template, instance } = repeating(basis)
      const w = world([template, instance])

      w.toggle(instance.id)
      expect(instancesOf(w.tasks, template.id)).toHaveLength(2)
      const next = instancesOf(w.tasks, template.id).find((t) => t.id !== instance.id)
      expect(next?.when).toEqual({ kind: 'date', date: '2026-11-14' })

      // Undo: the instance is open again as it was; the next one stays.
      w.toggle(instance.id)
      expect(w.get(instance.id)).toEqual(instance)
      expect(instancesOf(w.tasks, template.id)).toHaveLength(2)

      // Check it off again: no second next instance.
      w.toggle(instance.id)
      expect(w.get(instance.id)?.status).toBe('completed')
      expect(instancesOf(w.tasks, template.id)).toHaveLength(2)

      // The series goes on from the next instance.
      if (!next) throw new Error('no next instance')
      w.toggle(next.id, '2026-11-14')
      const open = instancesOf(w.tasks, template.id).filter((t) => t.status === 'open')
      expect(open.map((t) => t.when)).toEqual([{ kind: 'date', date: '2026-11-15' }])
    })
  }

  it('an instance reopened from the Logbook: completing the next one makes no third', () => {
    const { template, instance } = repeating('schedule')
    const w = world([template, instance])
    w.toggle(instance.id)
    w.toggle(instance.id)
    const next = instancesOf(w.tasks, template.id).find((t) => t.id !== instance.id)
    if (!next) throw new Error('no next instance')
    w.toggle(next.id)
    expect(instancesOf(w.tasks, template.id)).toHaveLength(2)
    // Once the reopened one is done too, the series goes on.
    w.toggle(instance.id)
    const open = instancesOf(w.tasks, template.id).filter((t) => t.status === 'open')
    expect(open).toHaveLength(1)
  })
})

describe('reopening an instance takes back the next one', () => {
  /**
   * A device with a replica: records with field timestamps, as the sync engine keeps them.
   * `sync` copies the changes another device has not seen yet, in both directions.
   */
  function device(clientId: string) {
    const clock = createClock(clientId)
    const records = new Map<string, EntityRecord>()
    const log: Parameters<typeof applyChange>[1][] = []
    const apply = (change: Parameters<typeof applyChange>[1]) => {
      const key = recordKey(change.entityType, change.entityId)
      records.set(key, applyChange(records.get(key), change))
    }
    const mutate = (entityType: EntityType, entityId: string, fields: Record<string, unknown>) => {
      const change = { id: ulid(), entityType, entityId, fields, ts: clock.now(), clientId }
      log.push(change)
      apply(change)
    }
    const writer: Writer = {
      create: (type, entity) => {
        const { id, ...fields } = entity
        mutate(type, id, fields)
      },
      mutate,
    }
    const all = <T>(type: EntityType, schema: { parse(data: unknown): T }): T[] =>
      [...records.values()].filter((r) => r.entityType === type).map((r) => schema.parse(r.data))
    const self = {
      writer,
      log,
      seen: new Set<string>(),
      receive(change: Parameters<typeof applyChange>[1]) {
        clock.receive(change.ts)
        apply(change)
      },
      snapshot(on = today) {
        const live = <T extends { deleted: boolean }>(items: T[]) => items.filter((i) => !i.deleted)
        return buildSnapshot(on, {
          tasks: live(all('task', Task)),
          projects: [],
          areas: [],
          headings: [],
          tags: [],
          checklist: live(all('checklistItem', ChecklistItem)),
          history: {
            fieldTs: (type, id) => records.get(recordKey(type, id))?.fieldTs,
            checklist: (taskId) =>
              all('checklistItem', ChecklistItem).filter((i) => i.taskId === taskId),
          },
        })
      },
      task(id: string) {
        const rec = records.get(recordKey('task', id))
        return rec ? Task.parse(rec.data) : undefined
      },
      deleted: (id: string) => {
        const rec = records.get(recordKey('task', id))
        return rec ? isDeleted(rec) : undefined
      },
      toggle(id: string, at?: string) {
        const ws = self.snapshot()
        const task = ws.tasks.find((t) => t.id === id)
        if (!task) throw new Error('no such task')
        toggleTask(writer, ws, task, at)
      },
      instances(templateId: string) {
        return self.snapshot().tasks.filter((t) => t.templateId === templateId)
      },
    }
    return self
  }
  function sync(a: ReturnType<typeof device>, b: ReturnType<typeof device>) {
    for (const change of a.log) {
      if (!b.seen.has(change.id)) b.receive(change)
      b.seen.add(change.id)
    }
    for (const change of b.log) {
      if (!a.seen.has(change.id)) a.receive(change)
      a.seen.add(change.id)
    }
  }

  function start(basis: 'schedule' | 'completion' = 'schedule') {
    const phone = device('PHONE00A')
    const template = newTask({
      title: 'Water the plants',
      when: { kind: 'anytime' },
      repeat: {
        unit: 'day',
        every: 1,
        basis,
        weekdays: [],
        start: '2026-11-01',
        until: null,
        deadlineDays: null,
      },
    })
    const instance = newTask({
      title: 'Water the plants',
      when: { kind: 'date', date: today },
      templateId: template.id,
    })
    phone.writer.create('task', template)
    phone.writer.create('checklistItem', newChecklistItem({ taskId: template.id, title: 'Tap' }))
    phone.writer.create('task', instance)
    const laptop = device('LAPTOP0A')
    sync(phone, laptop)
    return { phone, laptop, template, instance }
  }
  const other = (d: ReturnType<typeof device>, templateId: string, id: string) =>
    d.instances(templateId).find((t) => t.id !== id)

  for (const basis of ['schedule', 'completion'] as const) {
    it(`check off and undo (${basis}): one open instance again, as before`, () => {
      const { phone, template, instance } = start(basis)
      phone.toggle(instance.id)
      const next = other(phone, template.id, instance.id)
      expect(next?.createdAt).toBe(phone.task(instance.id)?.completedAt)

      phone.toggle(instance.id)
      expect(phone.task(instance.id)).toEqual(instance)
      expect(phone.instances(template.id).map((t) => t.id)).toEqual([instance.id])
      expect(phone.deleted(next?.id ?? '')).toBe(true)

      // And again: a new next one, and only one.
      phone.toggle(instance.id)
      const open = phone.instances(template.id).filter((t) => t.status === 'open')
      expect(open).toHaveLength(1)
      expect(open[0]?.id).not.toBe(next?.id)
    })
  }

  it('a next instance that was changed stays', () => {
    const { phone, template, instance } = start()
    phone.toggle(instance.id)
    const next = other(phone, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    phone.writer.mutate('task', next.id, { when: { kind: 'date', date: '2026-11-20' } })
    phone.toggle(instance.id)
    expect(phone.instances(template.id).map((t) => t.status)).toEqual(['open', 'open'])
  })

  it('a next instance with a ticked checklist item stays', () => {
    const { phone, template, instance } = start()
    phone.toggle(instance.id)
    const next = other(phone, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    const item = phone.snapshot().checklistByTask.get(next.id)?.[0]
    if (!item) throw new Error('no checklist item')
    expect(item.createdAt).toBe(next.createdAt)
    phone.writer.mutate('checklistItem', item.id, { done: true })
    phone.toggle(instance.id)
    expect(phone.instances(template.id)).toHaveLength(2)
  })

  it('a next instance that got a checklist item stays', () => {
    const { phone, template, instance } = start()
    phone.toggle(instance.id, '2026-11-13T09:00:00.000Z')
    const next = other(phone, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    phone.writer.create(
      'checklistItem',
      newChecklistItem({ taskId: next.id, title: 'Also the ferns' }),
    )
    phone.toggle(instance.id)
    expect(phone.instances(template.id)).toHaveLength(2)
  })

  it('a next instance that is completed stays, and so does the one after it', () => {
    const { phone, template, instance } = start()
    phone.toggle(instance.id, '2026-11-13T09:00:00.000Z')
    const next = other(phone, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    phone.toggle(next.id, '2026-11-13T10:00:00.000Z')
    phone.toggle(instance.id)
    const statuses = phone
      .instances(template.id)
      .map((t) => t.status)
      .sort()
    expect(statuses).toEqual(['completed', 'open', 'open'])
  })

  it('a canceled instance: reopening takes its next one back too', () => {
    const { phone, template, instance } = start()
    const ws = phone.snapshot()
    cancelTask(phone.writer, ws, ws.tasks.find((t) => t.id === instance.id) as Task)
    expect(phone.instances(template.id)).toHaveLength(2)
    phone.toggle(instance.id)
    expect(phone.instances(template.id).map((t) => t.id)).toEqual([instance.id])
  })

  it('two devices reopen at the same time: both end with the one instance', () => {
    const { phone, laptop, template, instance } = start()
    phone.toggle(instance.id)
    sync(phone, laptop)
    phone.toggle(instance.id)
    laptop.toggle(instance.id)
    sync(phone, laptop)
    for (const d of [phone, laptop]) {
      expect(d.instances(template.id).map((t) => [t.id, t.status])).toEqual([[instance.id, 'open']])
    }
  })

  it('one reopens while the other edits the next one: taken back on both, the edit kept on it', () => {
    const { phone, laptop, template, instance } = start()
    phone.toggle(instance.id)
    sync(phone, laptop)
    const next = other(laptop, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    laptop.writer.mutate('task', next.id, { notes: 'Twice this week' })
    phone.toggle(instance.id)
    sync(phone, laptop)
    for (const d of [phone, laptop]) {
      expect(d.instances(template.id).map((t) => t.id)).toEqual([instance.id])
      expect(d.deleted(next.id)).toBe(true)
      expect(d.task(next.id)?.notes).toBe('Twice this week')
    }
  })

  it('the edit arrives before the reopening: the next one stays', () => {
    const { phone, laptop, template, instance } = start()
    phone.toggle(instance.id)
    sync(phone, laptop)
    const next = other(laptop, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    laptop.writer.mutate('task', next.id, { notes: 'Twice this week' })
    sync(phone, laptop)
    phone.toggle(instance.id)
    sync(phone, laptop)
    for (const d of [phone, laptop]) expect(d.instances(template.id)).toHaveLength(2)
  })

  it('one reopens while the other completes the next one: two open, and no more follow', () => {
    const { phone, laptop, template, instance } = start()
    phone.toggle(instance.id, '2026-11-13T09:00:00.000Z')
    sync(phone, laptop)
    const next = other(laptop, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    laptop.toggle(next.id, '2026-11-13T10:00:00.000Z')
    phone.toggle(instance.id)
    sync(phone, laptop)
    for (const d of [phone, laptop]) {
      const open = d.instances(template.id).filter((t) => t.status === 'open')
      expect(open).toHaveLength(2)
      expect(d.deleted(next.id)).toBe(true)
    }
    // Completing one of the two makes nothing; the last one carries the series on.
    const [first, second] = phone.instances(template.id).filter((t) => t.status === 'open')
    phone.toggle(first?.id ?? '', '2026-11-13T11:00:00.000Z')
    expect(phone.instances(template.id).filter((t) => t.status === 'open')).toHaveLength(1)
    phone.toggle(second?.id ?? '', '2026-11-13T12:00:00.000Z')
    expect(phone.instances(template.id).filter((t) => t.status === 'open')).toHaveLength(1)
  })

  it('a selection with every open instance: the series goes on', () => {
    const { phone, laptop, template, instance } = start()
    // Two open instances, as an older version could leave them.
    phone.toggle(instance.id)
    sync(phone, laptop)
    const next = other(laptop, template.id, instance.id)
    if (!next) throw new Error('no next instance')
    laptop.writer.mutate('task', next.id, { notes: 'Changed' })
    sync(phone, laptop)
    phone.toggle(instance.id)
    expect(phone.instances(template.id)).toHaveLength(2)

    const ws = phone.snapshot()
    deleteTasks(
      phone.writer,
      ws,
      ws.tasks.filter((t) => t.templateId === template.id),
    )
    const left = phone.instances(template.id)
    expect(left).toHaveLength(1)
    expect(left[0]?.status).toBe('open')

    const again = phone.snapshot()
    toggleTasks(
      phone.writer,
      again,
      again.tasks.filter((t) => t.templateId === template.id),
    )
    const open = phone.instances(template.id).filter((t) => t.status === 'open')
    expect(open).toHaveLength(1)
  })
})
