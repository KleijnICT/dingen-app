import { addDays } from './dates.js'
import { eveningOnly } from './dayparts.js'
import type {
  Area,
  ChecklistItem,
  Daypart,
  Entity,
  EntityType,
  Heading,
  Project,
  Repeat,
  Tag,
  Task,
  When,
} from './entities.js'
import { newChecklistItem, newProject, newTask } from './factories.js'
import { ulid } from './ids.js'
import { orderBetween } from './order.js'
import {
  checklistMirror,
  firstOccurrence,
  instanceChecklist,
  instanceOf,
  nextOccurrence,
} from './repeat.js'
import * as views from './views.js'

/**
 * De handelingen van Dingen als pure stappen op een momentopname: afvinken
 * (met het volgende exemplaar), verplaatsen, herhaling instellen, verwijderen.
 * Web en MCP gebruiken dezelfde code; alleen de `Writer` verschilt.
 */

/** Wie de wijzigingen wegschrijft: de sync-engine van de browser, of de MCP-client. */
export interface Writer {
  create(entityType: EntityType, entity: Entity): void
  mutate(entityType: EntityType, entityId: string, fields: Record<string, unknown>): void
}

/** Alles wat de handelingen moeten weten; verwijderde entiteiten zijn er al uit. */
export interface Snapshot {
  today: string
  tasks: Task[]
  projects: Project[]
  areas: Area[]
  headings: Heading[]
  tags: Tag[]
  templateById: Map<string, Task>
  checklistByTask: Map<string, ChecklistItem[]>
  /**
   * What the replica knows beyond the live entities, for telling whether a task was changed
   * since it was created. Without it nothing counts as untouched, so nothing is taken back.
   */
  history?: History
}

/** The replica's field timestamps and the checklist items that were deleted too. */
export interface History {
  /** `fieldTs` of a record: per field the timestamp of the change that last set it. */
  fieldTs(entityType: EntityType, id: string): Record<string, string> | undefined
  /** Every checklist item of a task, the deleted ones too. */
  checklist(taskId: string): ChecklistItem[]
}

export function buildSnapshot(
  today: string,
  e: {
    tasks: Task[]
    projects: Project[]
    areas: Area[]
    headings: Heading[]
    tags: Tag[]
    checklist: ChecklistItem[]
    history?: History | undefined
  },
): Snapshot {
  const checklistByTask = new Map<string, ChecklistItem[]>()
  for (const item of e.checklist) {
    checklistByTask.set(item.taskId, [...(checklistByTask.get(item.taskId) ?? []), item])
  }
  for (const items of checklistByTask.values()) items.sort(views.byOrder)
  return {
    today,
    tasks: e.tasks,
    projects: e.projects,
    areas: e.areas,
    headings: e.headings,
    tags: e.tags,
    templateById: new Map(e.tasks.filter((t) => t.repeat !== null).map((t) => [t.id, t])),
    checklistByTask,
    ...(e.history ? { history: e.history } : {}),
  }
}

/**
 * Where a task can be moved to: a list (sets `when`, and the daypart when
 * given), a project, a heading, or an area.
 */
export type MoveTarget =
  | { kind: 'none' }
  | { kind: 'when'; when: When; daypart?: Daypart | null }
  | { kind: 'project'; projectId: string; headingId?: string | null }
  | { kind: 'area'; areaId: string }

/** Fields of an open instance that also change its repeating task, so later instances follow. */
const MIRRORED = new Set([
  'title',
  'notes',
  'tagIds',
  'projectId',
  'headingId',
  'areaId',
  'daypart',
  'duration',
  'reminder',
])

/** The one way to change a task: writes the change and mirrors it to the template when needed. */
export function commitTask(
  w: Writer,
  ws: Snapshot,
  task: Task,
  fields: Record<string, unknown>,
): void {
  if (Object.keys(fields).length === 0) return
  // Morning and afternoon are not written any more: they read as none.
  if (fields.daypart === 'morning' || fields.daypart === 'afternoon') {
    fields = { ...fields, daypart: null }
  }
  w.mutate('task', task.id, { ...fields, ...clearedSchedule(task, fields) })
  const template = task.templateId ? ws.templateById.get(task.templateId) : undefined
  if (!template || task.status !== 'open') return
  // A `when` without a date clears the instance's daypart and reminder (there is no day for
  // them), but the series keeps its own: later instances that do get a date start with them.
  const whenKind = (fields.when as When | undefined)?.kind
  const keepsSchedule = whenKind !== undefined && whenKind !== 'date'
  const mirrored = Object.fromEntries(
    Object.entries(fields).filter(
      ([k]) => MIRRORED.has(k) && !(keepsSchedule && (k === 'daypart' || k === 'reminder')),
    ),
  )
  if (Object.keys(mirrored).length > 0) w.mutate('task', template.id, mirrored)
}

/**
 * Without a date there is no daypart and no reminder: moving a task to the
 * Inbox, Anytime or Someday clears both. Only on the task itself, not on its
 * template, so later occurrences keep their daypart.
 */
function clearedSchedule(task: Task, fields: Record<string, unknown>): Record<string, unknown> {
  const when = fields.when as When | undefined
  if (!when || when.kind === 'date') return {}
  const cleared: Record<string, unknown> = {}
  if (task.daypart !== null || fields.daypart != null) cleared.daypart = null
  if (task.reminder !== null || fields.reminder != null) cleared.reminder = null
  return cleared
}

/**
 * How long a task that was just checked off stays in its list before it leaves, in
 * milliseconds. Within that time the checkbox reopens it in place. The same on every client
 * (spec/entities.md §11).
 */
export const CHECKED_LINGER_MS = 4000

/**
 * Completes an open task, or reopens a completed or canceled one. Completing an instance of a
 * repeating task creates the next one, with the instant of the completion as its `createdAt`.
 * Reopening an instance takes that next one back when nothing changed it since (see
 * `nextMadeBy` and `isUntouched`).
 */
export function toggleTask(
  w: Writer,
  ws: Snapshot,
  task: Task,
  now: string = new Date().toISOString(),
): void {
  if (task.status === 'open') {
    w.mutate('task', task.id, { status: 'completed', completedAt: now })
    spawnNext(w, ws, task, ws.today, now)
    return
  }
  w.mutate('task', task.id, { status: 'open', completedAt: null })
  const next = nextMadeBy(ws, task)
  if (next && isUntouched(ws, next)) w.mutate('task', next.id, { deleted: true })
}

/**
 * Cancels an open task: it goes to the Logbook as canceled. Like a completion, canceling an
 * instance of a repeating task creates the next one.
 */
export function cancelTask(
  w: Writer,
  ws: Snapshot,
  task: Task,
  now: string = new Date().toISOString(),
): void {
  if (task.status !== 'open') return
  w.mutate('task', task.id, { status: 'canceled', completedAt: now })
  spawnNext(w, ws, task, ws.today, now)
}

/** Deleting an open instance skips that occurrence: the next one appears at once. */
export function deleteTask(
  w: Writer,
  ws: Snapshot,
  task: Task,
  now: string = new Date().toISOString(),
): void {
  w.mutate('task', task.id, { deleted: true })
  if (task.status === 'open') spawnNext(w, ws, task, null, now)
}

/**
 * `toggleTask` for several tasks in one go (a selection): one after another in the order
 * given, each against the account as the ones before it left it. So when the selection holds
 * every open instance of a repeating task, the last one creates the next instance.
 */
export function toggleTasks(w: Writer, ws: Snapshot, tasks: readonly Task[]): void {
  inSequence(w, ws, tasks, toggleTask)
}

/** `cancelTask` for several tasks in one go; see `toggleTasks`. */
export function cancelTasks(w: Writer, ws: Snapshot, tasks: readonly Task[]): void {
  inSequence(w, ws, tasks, cancelTask)
}

/** `deleteTask` for several tasks in one go; see `toggleTasks`. */
export function deleteTasks(w: Writer, ws: Snapshot, tasks: readonly Task[]): void {
  inSequence(w, ws, tasks, deleteTask)
}

/**
 * Runs `action` on each task in turn. Every write also lands in a working copy of the
 * snapshot, which the next task is read from; a task that an earlier step deleted is left out,
 * and a task listed twice is taken once. All steps share one `now`.
 */
function inSequence(
  w: Writer,
  ws: Snapshot,
  tasks: readonly Task[],
  action: (w: Writer, ws: Snapshot, task: Task, now: string) => void,
): void {
  const now = new Date().toISOString()
  const taskById = new Map(ws.tasks.map((t) => [t.id, t]))
  for (const t of tasks) if (!taskById.has(t.id)) taskById.set(t.id, t)
  const checklistByTask = new Map(ws.checklistByTask)
  // Whatever this operation wrote has changed since it was created, or was created just now.
  const written = new Set<string>()
  const history: History | undefined = ws.history && {
    fieldTs: (type, id) => (written.has(id) ? undefined : ws.history?.fieldTs(type, id)),
    checklist: (taskId) => ws.history?.checklist(taskId) ?? [],
  }
  const writer: Writer = {
    create(type, entity) {
      w.create(type, entity)
      written.add(entity.id)
      if (type === 'task') taskById.set(entity.id, entity as Task)
      if (type === 'checklistItem') {
        const item = entity as ChecklistItem
        checklistByTask.set(item.taskId, [...(checklistByTask.get(item.taskId) ?? []), item])
      }
    },
    mutate(type, id, fields) {
      w.mutate(type, id, fields)
      written.add(id)
      const current = type === 'task' ? taskById.get(id) : undefined
      if (current) taskById.set(id, { ...current, ...fields } as Task)
    },
  }
  for (const id of new Set(tasks.map((t) => t.id))) {
    const task = taskById.get(id)
    if (!task || task.deleted) continue
    const live = [...taskById.values()].filter((t) => !t.deleted)
    const current: Snapshot = {
      ...ws,
      tasks: live,
      templateById: new Map(live.filter((t) => t.repeat !== null).map((t) => [t.id, t])),
      checklistByTask,
      ...(history ? { history } : {}),
    }
    action(writer, current, task, now)
  }
}

/**
 * The next instance that the completion (or cancellation) of `task` made: the instance of the
 * same template whose `createdAt` is exactly the `completedAt` of `task`. None for a plain
 * task, for an open one, and when that instance is gone.
 */
export function nextMadeBy(ws: Snapshot, task: Task): Task | undefined {
  if (task.templateId === null || task.completedAt === null) return undefined
  return ws.tasks.find(
    (t) =>
      t.id !== task.id &&
      t.templateId === task.templateId &&
      t.repeat === null &&
      t.createdAt === task.completedAt,
  )
}

/**
 * Is this task still as it was created: open, not deleted, no field changed and its checklist
 * as it came? Read from the replica's field timestamps: a task is created by one change, so
 * all its fields carry one timestamp until something changes one. Every checklist item of it
 * (deleted or not) must have been created with it (the same `createdAt`) and be unchanged too.
 */
export function isUntouched(ws: Snapshot, task: Task): boolean {
  const history = ws.history
  if (!history || task.status !== 'open' || task.deleted) return false
  if (!sameStamp(history.fieldTs('task', task.id))) return false
  return history
    .checklist(task.id)
    .every(
      (item) =>
        item.createdAt === task.createdAt && sameStamp(history.fieldTs('checklistItem', item.id)),
    )
}

/** Do all fields carry one and the same timestamp? Not when there is none. */
function sameStamp(fieldTs: Record<string, string> | undefined): boolean {
  if (!fieldTs) return false
  const stamps = new Set(Object.values(fieldTs))
  return stamps.size === 1
}

/**
 * Creates the next instance after `task`. On a schedule the next date follows
 * the instance's own date; after completion it follows `completedOn`. Nothing
 * is created while another instance of the template is open. The instance and
 * its checklist items get `now` as `createdAt`: the instant of the completion.
 */
function spawnNext(
  w: Writer,
  ws: Snapshot,
  task: Task,
  completedOn: string | null,
  now: string,
): void {
  const template = task.templateId ? ws.templateById.get(task.templateId) : undefined
  const rule = template?.repeat
  if (!template || !rule) return
  // A reopened instance stands beside the next one its completion made: no second next.
  if (hasOtherOpenInstance(ws, template.id, task.id)) return
  const instanceDate = task.when.kind === 'date' ? task.when.date : ws.today
  const after = rule.basis === 'completion' ? (completedOn ?? ws.today) : instanceDate
  const next = nextOccurrence(rule, after, ws.today)
  if (!next) return
  const instance = instanceOf(template, next, orderAfterSiblings(ws, template, task.id), now)
  w.create('task', instance)
  const items = instanceChecklist(ws.checklistByTask.get(template.id) ?? [], instance.id, now)
  for (const item of items) w.create('checklistItem', item)
}

/** Is another instance of this template open (and not deleted)? */
function hasOtherOpenInstance(ws: Snapshot, templateId: string, exceptId: string): boolean {
  return ws.tasks.some(
    (t) => t.templateId === templateId && t.id !== exceptId && t.status === 'open' && !t.deleted,
  )
}

/**
 * After a change to an open instance's checklist, makes the template's
 * checklist match it (matched by position; ticks are not copied).
 * `nextItems` is the instance's checklist as it is after the change.
 */
export function mirrorChecklist(
  w: Writer,
  ws: Snapshot,
  task: Task,
  nextItems: ChecklistItem[],
): void {
  const template = task.templateId ? ws.templateById.get(task.templateId) : undefined
  if (!template || task.status !== 'open') return
  const plan = checklistMirror(ws.checklistByTask.get(template.id) ?? [], nextItems)
  for (const u of plan.update) w.mutate('checklistItem', u.id, u.fields)
  for (const c of plan.create) {
    w.create('checklistItem', newChecklistItem({ ...c, taskId: template.id }))
  }
  for (const id of plan.remove) w.mutate('checklistItem', id, { deleted: true })
}

function orderAfterSiblings(ws: Snapshot, like: Task, exceptId: string): string {
  const siblings = like.projectId
    ? views
        .projectTasks(ws.tasks, like.projectId)
        .filter((s) => s.headingId === like.headingId && s.id !== exceptId)
    : like.areaId
      ? views.areaTasks(ws.tasks, like.areaId).filter((s) => s.id !== exceptId)
      : []
  return orderBetween(siblings.at(-1)?.order ?? like.order, null)
}

/**
 * Gives a task a repeat rule. A plain task becomes the first instance of a new
 * template with the same content; an instance's template gets the new rule and
 * the instance moves to the rule's first date.
 */
export function setRepeat(w: Writer, ws: Snapshot, task: Task, rule: Repeat): void {
  const first = firstOccurrence(rule, ws.today)
  if (!first) return
  const deadline = rule.deadlineDays === null ? null : addDays(first, rule.deadlineDays)
  const existing = task.templateId ? ws.templateById.get(task.templateId) : undefined
  if (existing) {
    w.mutate('task', existing.id, { repeat: rule })
    w.mutate('task', task.id, { when: { kind: 'date', date: first }, deadline })
    return
  }
  const template: Task = {
    ...task,
    id: ulid(),
    createdAt: new Date().toISOString(),
    status: 'open',
    completedAt: null,
    when: { kind: 'anytime' },
    deadline: null,
    repeat: rule,
    templateId: null,
    daypart: eveningOnly(task.daypart),
    todayOrder: null,
  }
  w.create('task', template)
  for (const item of instanceChecklist(ws.checklistByTask.get(task.id) ?? [], template.id)) {
    w.create('checklistItem', item)
  }
  w.mutate('task', task.id, {
    templateId: template.id,
    when: { kind: 'date', date: first },
    deadline,
  })
}

/**
 * A copy of `task` that sorts right below it in every list: the same title,
 * notes, planning, deadline, tags and place (project or area and heading), its
 * checklist with every item open again. The copy is a plain open task: it does
 * not repeat and is not assigned to anyone.
 */
export function duplicateOf(ws: Snapshot, task: Task): { task: Task; checklist: ChecklistItem[] } {
  const nextOrder = (key: (t: Task) => string | null, from: string): string | null => {
    let next: string | null = null
    for (const other of ws.tasks) {
      const k = key(other)
      if (k !== null && k > from && (next === null || k < next)) next = k
    }
    return next
  }
  const copy: Task = {
    ...task,
    id: ulid(),
    createdAt: new Date().toISOString(),
    deleted: false,
    status: 'open',
    completedAt: null,
    repeat: null,
    templateId: null,
    assigneeId: null,
    daypart: eveningOnly(task.daypart),
    tagIds: [...task.tagIds],
    order: orderBetween(
      task.order,
      nextOrder((t) => t.order, task.order),
    ),
    todayOrder:
      task.todayOrder === null
        ? null
        : orderBetween(task.todayOrder, nextOrder(views.todayKey, task.todayOrder)),
  }
  const checklist = (ws.checklistByTask.get(task.id) ?? []).map((item) =>
    newChecklistItem({ title: item.title, order: item.order, taskId: copy.id }),
  )
  return { task: copy, checklist }
}

/** Writes the copy of `task` (see `duplicateOf`) and returns it. */
export function duplicateTask(w: Writer, ws: Snapshot, task: Task): Task {
  const { task: copy, checklist } = duplicateOf(ws, task)
  w.create('task', copy)
  for (const item of checklist) w.create('checklistItem', item)
  return copy
}

/**
 * The project a task becomes (see `convertTaskToProject`): the task's title,
 * notes, tags, plan date and deadline, in the task's area (or the area of its
 * project), below the other projects there. The Inbox becomes Anytime; a
 * daypart, reminder, duration and assignee belong to tasks and are dropped.
 * Each checklist item becomes a task in the project, in the same order; a
 * ticked item becomes a completed task.
 */
export function projectOf(ws: Snapshot, task: Task): { project: Project; tasks: Task[] } {
  const areaId = task.projectId
    ? (ws.projects.find((p) => p.id === task.projectId)?.areaId ?? null)
    : task.areaId
  const siblings = views.projectsOf(ws.projects, areaId)
  const project = newProject({
    title: task.title,
    notes: task.notes,
    areaId,
    when: task.when.kind === 'inbox' ? { kind: 'anytime' } : task.when,
    deadline: task.deadline,
    tagIds: [...task.tagIds],
    order: orderBetween(siblings.at(-1)?.order ?? null, null),
  })
  const now = new Date().toISOString()
  let order: string | null = null
  const tasks = (ws.checklistByTask.get(task.id) ?? []).map((item) => {
    order = orderBetween(order, null)
    return newTask({
      title: item.title,
      projectId: project.id,
      when: { kind: 'anytime' },
      order,
      status: item.done ? 'completed' : 'open',
      completedAt: item.done ? now : null,
    })
  })
  return { project, tasks }
}

/**
 * Turns a task into a project (see `projectOf`) and deletes the task the
 * normal way, so sync and the Logbook see an ordinary deletion. Returns the
 * new project. The hidden template of a repeating task cannot be converted.
 */
export function convertTaskToProject(w: Writer, ws: Snapshot, task: Task): Project {
  if (task.repeat !== null) throw new Error('A repeating task template cannot become a project')
  const { project, tasks } = projectOf(ws, task)
  w.create('project', project)
  for (const t of tasks) w.create('task', t)
  deleteTask(w, ws, task)
  return project
}

/** Ends the repetition; the current instance stays as an ordinary task. */
export function stopRepeat(w: Writer, ws: Snapshot, task: Task): void {
  const template = task.templateId ? ws.templateById.get(task.templateId) : undefined
  if (template) w.mutate('task', template.id, { deleted: true })
  w.mutate('task', task.id, { templateId: null })
}

export function toggleProject(w: Writer, project: Project): void {
  const completing = project.status === 'open'
  w.mutate('project', project.id, {
    status: completing ? 'completed' : 'open',
    completedAt: completing ? new Date().toISOString() : null,
  })
}

/** Deletes a project with its headings and tasks. */
export function deleteProject(w: Writer, ws: Snapshot, project: Project): void {
  for (const task of ws.tasks) {
    if (task.projectId === project.id) w.mutate('task', task.id, { deleted: true })
  }
  for (const heading of ws.headings) {
    if (heading.projectId === project.id) w.mutate('heading', heading.id, { deleted: true })
  }
  w.mutate('project', project.id, { deleted: true })
}

/**
 * Deletes a heading. Its tasks stay in the project, without a heading: open
 * and done ones, and the template of a repeating task, so no task points at
 * a deleted heading.
 */
export function deleteHeading(w: Writer, ws: Pick<Snapshot, 'tasks'>, heading: Heading): void {
  for (const task of ws.tasks) {
    if (!task.deleted && task.headingId === heading.id) {
      w.mutate('task', task.id, { headingId: null })
    }
  }
  w.mutate('heading', heading.id, { deleted: true })
}

/** Deletes an area with everything in it: its projects (and their tasks) and its loose tasks. */
export function deleteArea(w: Writer, ws: Snapshot, area: Area): void {
  for (const project of ws.projects) {
    if (project.areaId === area.id) deleteProject(w, ws, project)
  }
  for (const task of ws.tasks) {
    if (task.areaId === area.id && task.projectId === null) {
      w.mutate('task', task.id, { deleted: true })
    }
  }
  w.mutate('area', area.id, { deleted: true })
}

/**
 * Moves a task. A task has a project or an area, never both; a heading implies
 * its project. Leaving the Inbox for a container makes the task Anytime.
 */
export function moveTask(w: Writer, ws: Snapshot, task: Task, target: MoveTarget): void {
  commitTask(w, ws, task, moveFields(ws, task, target))
}

/** The field changes that `moveTask` would make; empty when nothing changes. */
export function moveFields(ws: Snapshot, task: Task, target: MoveTarget): Record<string, unknown> {
  const fields: Record<string, unknown> = {}
  const leavingInbox = () => {
    if (task.when.kind === 'inbox') fields.when = { kind: 'anytime' } satisfies When
  }
  switch (target.kind) {
    case 'none':
      if (task.projectId === null && task.areaId === null) return fields
      fields.projectId = null
      fields.areaId = null
      fields.headingId = null
      break
    case 'when': {
      // No daypart given: a task keeps its evening (on another date too). A stored
      // morning or afternoon reads as none and is never written again.
      const own = eveningOnly(task.daypart)
      const daypart =
        target.when.kind === 'date'
          ? target.daypart === undefined
            ? own
            : eveningOnly(target.daypart)
          : null
      // Back to the Inbox means unprocessed again: no list either.
      const toInbox =
        target.when.kind === 'inbox' && (task.projectId !== null || task.areaId !== null)
      if (sameWhen(task.when, target.when) && own === daypart && !toInbox) return fields
      if (!sameWhen(task.when, target.when) || own !== daypart) {
        fields.when = target.when
        fields.daypart = daypart
      }
      if (toInbox) {
        fields.projectId = null
        fields.areaId = null
        fields.headingId = null
      }
      break
    }
    case 'project': {
      const headingId = target.headingId ?? null
      if (task.projectId === target.projectId && task.headingId === headingId) return fields
      fields.projectId = target.projectId
      fields.headingId = headingId
      fields.areaId = null
      const siblings = views
        .projectTasks(ws.tasks, target.projectId)
        .filter((s) => s.headingId === headingId && s.id !== task.id)
      fields.order = orderBetween(siblings.at(-1)?.order ?? null, null)
      leavingInbox()
      break
    }
    case 'area': {
      if (task.areaId === target.areaId && task.projectId === null) return fields
      fields.areaId = target.areaId
      fields.projectId = null
      fields.headingId = null
      const siblings = views.areaTasks(ws.tasks, target.areaId).filter((s) => s.id !== task.id)
      fields.order = orderBetween(siblings.at(-1)?.order ?? null, null)
      leavingInbox()
      break
    }
  }
  return fields
}

function sameWhen(a: When, b: When): boolean {
  if (a.kind !== b.kind) return false
  return a.kind === 'date' && b.kind === 'date' ? a.date === b.date : true
}
