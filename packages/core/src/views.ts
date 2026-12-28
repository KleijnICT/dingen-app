import { toCalendarDate } from './dates.js'
import type { Area, CalendarDate, ChecklistItem, Heading, Project, Task } from './entities.js'
import { compareOrder } from './order.js'

export { toCalendarDate }

/**
 * De lijsten als pure functies. Gedeeld door web, server en MCP,
 * zodat "Vandaag" overal hetzelfde betekent.
 */

export function isOpen(item: Task | Project): boolean {
  return !item.deleted && item.status === 'open' && !('repeat' in item && item.repeat !== null)
}

/**
 * The Inbox holds every open task that is not processed yet: one without a
 * project or area. A task needs both a list and a When (a date, Anytime or
 * Someday) to leave it; one with a date but no list also shows on that date.
 */
export function isInbox(task: Task): boolean {
  return isOpen(task) && task.projectId === null && task.areaId === null
}

/** Vandaag: gepland voor vandaag of eerder, of een deadline die vandaag of eerder is. */
export function isToday(item: Task | Project, today: CalendarDate): boolean {
  if (!isOpen(item)) return false
  if (item.when.kind === 'date' && item.when.date <= today) return true
  return item.deadline !== null && item.deadline <= today
}

/** De datum waarop een item in Binnenkort staat: zijn datum, anders zijn deadline. */
export function upcomingDate(item: Task | Project, today: CalendarDate): CalendarDate | null {
  if (!isOpen(item) || isToday(item, today)) return null
  if (item.when.kind === 'date') return item.when.date
  return item.deadline !== null && item.deadline > today ? item.deadline : null
}

export function isUpcoming(item: Task | Project, today: CalendarDate): boolean {
  return upcomingDate(item, today) !== null
}

/**
 * Anytime: what is available now and not in Today, Inbox or Someday. A task is in Today or
 * in Anytime, never both (a deadline that has come puts it in Today too).
 */
export function isAnytime(item: Task | Project, today: CalendarDate): boolean {
  return isOpen(item) && item.when.kind === 'anytime' && !isToday(item, today)
}

/**
 * Taken zonder project, of met een open project. Taken van een afgerond,
 * geannuleerd of verwijderd project zijn nergens zichtbaar behalve in het
 * Logboek; de lijstfuncties verwachten deze filtering vooraf.
 */
export function available(tasks: Task[], projects: Project[]): Task[] {
  const open = new Set(projects.filter(isOpen).map((p) => p.id))
  return tasks.filter((t) => t.projectId === null || open.has(t.projectId))
}

/**
 * A project that waits: on Someday, or planned for a date after `today`. Its date is not copied
 * to its tasks; the project itself is in Upcoming, and its tasks are not available yet.
 */
export function isWaitingProject(project: Project, today: CalendarDate): boolean {
  if (!isOpen(project)) return false
  if (project.when.kind === 'someday') return true
  return project.when.kind === 'date' && project.when.date > today
}

/**
 * For Anytime: tasks that are not in a waiting project (on Someday or planned for a later date).
 * A task of such a project with its own date or deadline is still in Today or Upcoming.
 */
export function notInWaitingProject(
  tasks: Task[],
  projects: Project[],
  today: CalendarDate,
): Task[] {
  const waiting = new Set(projects.filter((p) => isWaitingProject(p, today)).map((p) => p.id))
  return tasks.filter((t) => t.projectId === null || !waiting.has(t.projectId))
}

/** Taken van een project, zonder templates. */
export function projectTasks(tasks: Task[], projectId: string): Task[] {
  return tasks
    .filter((t) => !t.deleted && t.repeat === null && t.projectId === projectId)
    .sort(byOrder)
}

export function headingsOf(headings: Heading[], projectId: string): Heading[] {
  return headings.filter((h) => !h.deleted && h.projectId === projectId).sort(byOrder)
}

/** Taken direct in een gebied (niet via een project). */
export function areaTasks(tasks: Task[], areaId: string): Task[] {
  return tasks
    .filter((t) => !t.deleted && t.repeat === null && t.projectId === null && t.areaId === areaId)
    .sort(byOrder)
}

export function projectsOf(projects: Project[], areaId: string | null): Project[] {
  return projects.filter((p) => isOpen(p) && p.areaId === areaId).sort(byOrder)
}

export function checklistOf(items: ChecklistItem[], taskId: string): ChecklistItem[] {
  return items.filter((i) => !i.deleted && i.taskId === taskId).sort(byOrder)
}

export function checklistProgress(items: ChecklistItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.done).length, total: items.length }
}

export function openAreas(areas: Area[]): Area[] {
  return areas.filter((a) => !a.deleted).sort(byOrder)
}

/** Voortgang van een project: afgerond / (open + afgerond), 0 zonder taken. */
export function progress(projectId: string, tasks: Task[]): number {
  let open = 0
  let done = 0
  for (const t of tasks) {
    if (t.deleted || t.repeat !== null || t.projectId !== projectId) continue
    if (t.status === 'open') open += 1
    else if (t.status === 'completed') done += 1
  }
  return open + done === 0 ? 0 : done / (open + done)
}

export function isSomeday(item: Task | Project): boolean {
  return isOpen(item) && item.when.kind === 'someday'
}

export function isLogbook(item: Task | Project): boolean {
  return !item.deleted && item.status !== 'open' && !('repeat' in item && item.repeat !== null)
}

/** By order; equal orders (from an import, or two devices) fall back to the id, so the row is stable. */
export function byOrder<T extends { order: string; id: string }>(a: T, b: T): number {
  return compareOrder(a.order, b.order) || compareOrder(a.id, b.id)
}

/** Vandaag heeft een eigen volgorde; zonder eigen plek volgt een taak zijn projectvolgorde. */
export function todayKey(task: Task): string {
  return task.todayOrder ?? task.order
}

export function byTodayOrder(a: Task, b: Task): number {
  return compareOrder(todayKey(a), todayKey(b)) || compareOrder(a.id, b.id)
}

export function byCompletedDesc<T extends { completedAt: string | null }>(a: T, b: T): number {
  return (b.completedAt ?? '').localeCompare(a.completedAt ?? '')
}

export function inbox(tasks: Task[]): Task[] {
  return tasks.filter(isInbox).sort(byOrder)
}

export function today(tasks: Task[], date: CalendarDate): Task[] {
  return tasks.filter((t) => isToday(t, date)).sort(byTodayOrder)
}

export function upcoming(tasks: Task[], date: CalendarDate): Task[] {
  return tasks
    .filter((t) => isUpcoming(t, date))
    .sort((a, b) => {
      const da = upcomingDate(a, date) ?? ''
      const db = upcomingDate(b, date) ?? ''
      return da.localeCompare(db) || byOrder(a, b)
    })
}

export function anytime(tasks: Task[], date: CalendarDate): Task[] {
  return tasks.filter((t) => isAnytime(t, date)).sort(byOrder)
}

export function someday(tasks: Task[]): Task[] {
  return tasks.filter(isSomeday).sort(byOrder)
}

export function logbook(tasks: Task[]): Task[] {
  return tasks.filter(isLogbook).sort(byCompletedDesc)
}
