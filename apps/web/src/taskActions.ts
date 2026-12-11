import { type ChecklistItem, type Snapshot, type Task, views, type Writer } from '@dingen/core'
import { useEffect, useRef, useState } from 'react'

export {
  commitTask,
  deleteArea,
  deleteProject,
  deleteTask,
  deleteTasks,
  duplicateTask,
  type MoveTarget,
  mirrorChecklist,
  moveFields,
  moveTask,
  setRepeat,
  stopRepeat,
} from '@dingen/core'

import {
  CHECKED_LINGER_MS,
  commitTask,
  convertTaskToProject,
  type MoveTarget,
  moveFields,
  newTask,
  orderBetween,
  type Project,
  toggleProject as toggleProjectFields,
  toggleTask as toggleTaskFields,
} from '@dingen/core'
import { navigate, projectPath } from './router.js'
import { playChecklistSound, playCompletionSound } from './sound.js'

export { whenFields } from './dayparts.js'

/**
 * Completes an open task or reopens a closed one (see `toggleTask` in the core), with the soft
 * sound when it is completed (spec/entities.md §11). Every checkbox and menu in this app goes
 * through here or through `toggleProject`, so changes that arrive by sync never sound.
 */
export function toggleTask(engine: Writer, ws: Snapshot, task: Task): void {
  if (task.status === 'open') playCompletionSound()
  toggleTaskFields(engine, ws, task)
}

/** Completes an open project or reopens a closed one, with the sound when it is completed. */
export function toggleProject(engine: Writer, project: Project): void {
  if (project.status === 'open') playCompletionSound()
  toggleProjectFields(engine, project)
}

/**
 * Ticks or unticks a checklist item, with the higher sound when it is ticked (spec/entities.md
 * §11). The checkbox in the task panel goes through here, so items ticked by sync never sound.
 */
export function toggleChecklistItem(engine: Writer, item: ChecklistItem): void {
  if (!item.done) playChecklistSound()
  engine.mutate('checklistItem', item.id, { done: !item.done })
}

/** Turns `task` into a project (see `convertTaskToProject`) and opens the project's page. */
export function convertToProject(engine: Writer, ws: Snapshot, task: Task): void {
  navigate(projectPath(convertTaskToProject(engine, ws, task).id))
}

/**
 * The field changes for several tasks that go to the same place at once, in the order given.
 * `moveFields` puts each task after the last one already there, so on their own they would all
 * get the same order; here each one that gets an order lands after the one before it.
 */
export function batchFields<T extends Task>(
  tasks: readonly T[],
  fieldsFor: (task: T, index: number) => Record<string, unknown>,
): { task: T; fields: Record<string, unknown> }[] {
  let last: string | null = null
  return tasks.map((task, index) => {
    const fields = fieldsFor(task, index)
    if (typeof fields.order === 'string') {
      if (last !== null && fields.order <= last) fields.order = orderBetween(last, null)
      last = fields.order as string
    }
    return { task, fields }
  })
}

/** Moves several tasks to the same place (the toolbar's Move, a drag of a selection). */
export function moveTasks(
  engine: Writer,
  ws: Snapshot,
  tasks: readonly Task[],
  target: MoveTarget,
) {
  // One snapshot for all of them; the sync engine pushes the changes together.
  for (const { task, fields } of batchFields(tasks, (task) => moveFields(ws, task, target))) {
    commitTask(engine, ws, task, fields)
  }
}

/** Gives `task` the order that puts it between `before` and `after` in a sorted list. */
export function reorder(
  engine: Writer,
  entityType: 'task' | 'project' | 'area' | 'heading',
  id: string,
  before: { order: string } | undefined,
  after: { order: string } | undefined,
): void {
  engine.mutate(entityType, id, {
    order: orderBetween(before?.order ?? null, after?.order ?? null),
  })
}

/**
 * A new, empty task, in the Inbox (made from a list; a project or area page uses `createListTask`): after the last task there, with
 * the tag of the active tag filter. Filling in List or When in the panel moves it on.
 */
export function newInboxTask(ws: Pick<Snapshot, 'tasks'>, tagId: string | null = null): Task {
  const last = views.inbox(ws.tasks).at(-1)
  return newTask({
    title: '',
    when: { kind: 'inbox' },
    tagIds: tagId ? [tagId] : [],
    order: orderBetween(last?.order ?? null, null),
  })
}

/**
 * Creates a new, empty task in a project (without a heading) or an area, and returns it. It is
 * Anytime, so it is processed; it goes after the last open task in `siblings` and carries the
 * tag of the active tag filter.
 */
export function createListTask(
  engine: Writer,
  list: { projectId: string } | { areaId: string },
  siblings: Task[],
  tagId: string | null = null,
): Task {
  const last = siblings
    .filter((task) => task.status === 'open' && task.headingId === null)
    .reduce<string | null>(
      (max, task) => (max === null || task.order > max ? task.order : max),
      null,
    )
  const task = newTask({
    title: '',
    ...list,
    when: { kind: 'anytime' },
    tagIds: tagId ? [tagId] : [],
    order: orderBetween(last, null),
  })
  engine.create('task', task)
  return task
}

/** Creates a new, empty task in the Inbox (see `newInboxTask`) and returns it. */
export function createInboxTask(engine: Writer, ws: Snapshot, tagId: string | null = null): Task {
  const task = newInboxTask(ws, tagId)
  engine.create('task', task)
  return task
}

/**
 * The tasks a list shows while some linger: `visible` plus the lingering ones that left it
 * (looked up in `all`, so they show as they are now), each in its place by `sort`.
 */
export function withLingering(
  visible: Task[],
  all: Task[],
  lingering: ReadonlySet<string>,
  sort: (a: Task, b: Task) => number = views.byOrder,
): Task[] {
  if (lingering.size === 0) return visible
  const byId = new Map(all.map((t) => [t.id, t]))
  const shown = [...visible]
  for (const id of lingering) {
    const current = byId.get(id)
    if (current && !current.deleted && !shown.some((t) => t.id === id)) shown.push(current)
  }
  return shown.sort(sort)
}

/**
 * A task whose checkbox was just clicked stays where it is for `CHECKED_LINGER_MS`, so the
 * action registers and can be undone: clicking the checkbox again within that time puts it
 * back, in place. After that it leaves the list (when it no longer belongs there). Every task
 * gets its own time. In the Logbook the same holds the other way round: a reopened task stays
 * a moment before it goes back to its list.
 *
 * Returns the tasks to show, a toggle that handles the lingering, and `place`: the task as it
 * was before its first click, for a list that places a task by a field the click changes
 * (the Logbook, by `completedAt`).
 */
export function useLinger(
  visible: Task[],
  ws: Snapshot,
  engine: Writer,
  sort: (a: Task, b: Task) => number = views.byOrder,
): { shown: Task[]; toggle: (task: Task) => void; place: (task: Task) => Task } {
  const [lingering, setLingering] = useState<Set<string>>(new Set())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const before = useRef(new Map<string, Task>())

  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const t of pending.values()) clearTimeout(t)
    }
  }, [])

  const place = (task: Task): Task => before.current.get(task.id) ?? task
  const shown = withLingering(visible, ws.tasks, lingering, (a, b) => sort(place(a), place(b)))

  function toggle(task: Task) {
    toggleTask(engine, ws, task)
    if (!before.current.has(task.id)) before.current.set(task.id, task)
    setLingering((s) => new Set(s).add(task.id))
    const existing = timers.current.get(task.id)
    if (existing) clearTimeout(existing)
    timers.current.set(
      task.id,
      setTimeout(() => {
        timers.current.delete(task.id)
        before.current.delete(task.id)
        setLingering((s) => {
          const next = new Set(s)
          next.delete(task.id)
          return next
        })
      }, CHECKED_LINGER_MS),
    )
  }

  return { shown, toggle, place }
}
