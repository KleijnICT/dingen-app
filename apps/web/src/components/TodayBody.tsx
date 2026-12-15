import { type Area, type Project, type Task, views } from '@dingen/core'
import { useDndContext } from '@dnd-kit/core'
import type { ReactNode } from 'react'
import { showsEvening, todaySections, totalText } from '../dayparts.js'
import type { TaskGroupInfo } from '../dnd.js'
import { useLocale, useT } from '../i18n/index.js'
import type { MoveTarget } from '../taskActions.js'
import { DayEvents } from './CalendarEvents.js'
import { GroupHeading } from './GroupHeading.js'
import { MoonIcon } from './Icons.js'

/** A group of Today's tasks by project or area, as ListPage makes them. */
export interface ContainerGroup {
  key: string
  /** The project of a project group, else null. */
  project: Project | null
  /** The area of an area group, else null. */
  area: Area | null
  title: string
  href: string
  tasks: Task[]
  target: MoveTarget
}

interface Props {
  today: string
  tasks: Task[]
  view: 'manual' | 'grouped'
  /** Focus mode: only tasks, no events, no projects, no empty groups. */
  focus?: boolean
  /** The area filter; hides the events of calendars that belong to another area. */
  area?: string | null
  /** The projects planned for today; above the tasks of the day. */
  projects: ReactNode
  /** A sortable group of rows (ListPage's `group`). */
  group: (
    key: string,
    target: MoveTarget | null,
    tasks: Task[],
    orderField: TaskGroupInfo['orderField'],
    showCaption: boolean | undefined,
    daypart?: 'evening' | null,
  ) => ReactNode
  groupByContainer: (tasks: Task[]) => ContainerGroup[]
}

/**
 * Today as in Things: the calendar events of the day together at the top,
 * then the projects and the tasks of the day in their Today order, then one
 * section This Evening. That section only shows when it has a task, or while
 * something is dragged. Dropping a task in it plans it for this evening;
 * dropping it in the list above takes the evening off. The heading shows the
 * estimated time of its open tasks.
 */
export function TodayBody({
  today,
  tasks,
  view,
  focus = false,
  area = null,
  projects,
  group,
  groupByContainer,
}: Props) {
  const t = useT()
  const locale = useLocale()
  const dragging = useDndContext().active !== null
  const sections = todaySections(tasks)
  const todayWhen = { kind: 'date', date: today } as const

  const rows = (slot: 'none' | 'evening', items: Task[]) => {
    const daypart = slot === 'evening' ? 'evening' : null
    if (focus && items.length === 0 && !dragging) return null
    // "My order" is one list per section with its own order; "By project" follows each
    // project's order. An empty section is still a place to drop while dragging.
    if (view === 'manual' || items.length === 0) {
      return group(slot, { kind: 'when', when: todayWhen, daypart }, items, 'todayOrder', undefined)
    }
    return groupByContainer([...items].sort(views.byOrder)).map((g) => (
      <div key={g.key} className="group">
        {g.key !== 'none' && (
          <GroupHeading project={g.project} area={g.area} title={g.title} href={g.href} level={3} />
        )}
        {group(`${slot}:${g.key}`, g.target, g.tasks, 'order', false, daypart)}
      </div>
    ))
  }

  const total = totalText(sections.evening, locale)
  return (
    <>
      {!focus && <DayEvents date={today} area={area} />}
      {!focus && projects}
      {rows('none', sections.day)}
      {showsEvening(sections.evening.length, dragging) && (
        <section className="group daypart-group evening">
          <h2 className="group-title daypart-title">
            <span className="daypart-name">
              <MoonIcon size={14} className="daypart-icon" />
              {t('when.evening')}
            </span>
            {total && (
              <span className="duration-total" title={t('today.daypartTotal', { duration: total })}>
                {total}
              </span>
            )}
          </h2>
          {rows('evening', sections.evening)}
        </section>
      )}
    </>
  )
}

/** ` · 30m`: the estimated time of today's open tasks, after the date; nothing at zero. */
export function TodayTotal({ tasks }: { tasks: Task[] }) {
  const t = useT()
  const total = totalText(tasks, useLocale())
  if (!total) return null
  const label = t('today.total', { duration: total })
  return (
    <>
      <span aria-hidden="true"> · </span>
      <span className="day-total" title={label}>
        {total}
      </span>
    </>
  )
}
