import { type Task, toggleTasks } from '@dingen/core'
import {
  CalendarClock,
  CircleCheck,
  CirclePlus,
  EllipsisVertical,
  FolderInput,
  type LucideIcon,
  Tag as TagIcon,
  TextSearch,
  Trash2,
  UserRoundPlus,
} from 'lucide-react'
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useAgents } from '../agents.js'
import { useT } from '../i18n/index.js'
import { BAR_ORDER, type BarButton, barLayout, barSlots } from '../selectionBar.js'
import { playCompletionSound } from '../sound.js'
import { useEngine, useWorkspace } from '../store/context.js'
import { commitTask, whenFields } from '../taskActions.js'
import { bulkAction } from '../undo.js'
import { AssigneeList } from './Assignee.js'
import { Sheet, SheetDivider, SheetSection, useDismiss } from './Menu.js'
import { MoveList } from './MoveList.js'
import { ScheduleField } from './ScheduleField.js'
import { BulkTags, DeleteQuestion } from './SelectionTools.js'
import { useNarrow } from './SidebarDrawer.js'
import type { TaskList } from './useTaskList.js'
import { WhenPicker } from './WhenPicker.js'

/**
 * Where a page's list buttons go: the head of the content pane on a desktop, the bar at the
 * bottom of the screen on a phone.
 */
export const ToolbarSlot = createContext<HTMLElement | null>(null)

/** Window-level actions a page can start. */
export const ShellActions = createContext<{ openSearch: () => void }>({ openSearch: () => {} })

/** Renders a page's buttons into the content pane's head, or the bottom bar on a phone. */
export function PageToolbar({ children }: { children: ReactNode }) {
  const slot = useContext(ToolbarSlot)
  return slot ? createPortal(children, slot) : null
}

interface ButtonProps {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  expanded?: boolean
}

/** A list action: an icon button in the pane head, a wider touch target in the bottom bar. */
export function ToolbarButton({ icon: Icon, label, onClick, disabled, expanded }: ButtonProps) {
  const narrow = useNarrow()
  return (
    <button
      type="button"
      className={narrow ? 'toolbar-button' : 'icon-button'}
      aria-label={label}
      title={label}
      disabled={disabled}
      aria-expanded={expanded}
      onClick={onClick}
    >
      <Icon size={narrow ? 18 : 16} aria-hidden="true" />
    </button>
  )
}

interface TaskToolbarProps {
  /** Adds a task; left out where a list cannot take new tasks. */
  onNew?: (() => void) | undefined
  /** Buttons between New and When (New heading, New project). */
  extra?: ReactNode
  /** The page's task list, whose selection the buttons act on; left out where there is none. */
  list?: TaskList
}

type Popup = 'when' | 'move' | 'tags' | 'assign' | 'more'

/** A button's place in the bar is reserved by this width (narrow / wide). */
const BUTTON_WIDTH = { narrow: 44, wide: 32 }
/** The gap before Complete. */
const COMPLETE_GAP = 16

/**
 * The bar under a list of tasks: new, plan, move, tag and search. With several tasks
 * selected (or in selection mode) it is the selection bar of spec/entities.md §11: When,
 * Move, Tags, Assign and Delete in that order, ⋮ for those without room, then after a gap
 * Complete. Actions on several tasks can be undone from the notice that follows.
 */
export function TaskToolbar({ onNew, extra, list }: TaskToolbarProps) {
  const t = useT()
  const engine = useEngine()
  const ws = useWorkspace()
  const { openSearch } = useContext(ShellActions)
  // On a desktop Search sits in the sidebar's head; on a phone it stays in this bar.
  const narrow = useNarrow()
  const [chosen, setPopup] = useState<Popup | null>(null)
  // Assigning only shows once there is an agent to assign to.
  const hasAgents = useAgents().length > 0
  const root = useRef<HTMLDivElement>(null)
  const count = useRef<HTMLSpanElement>(null)
  const selection = list?.selection ?? []
  const many = selection.length > 1
  const selecting = list?.selecting ?? false
  const asking = list?.askingDelete ?? false
  const cancelDelete = list?.cancelDelete
  const dismiss = () => {
    setPopup(null)
    cancelDelete?.()
  }
  useDismiss(chosen !== null || asking, dismiss, root)
  // The open tasks among the selection; When, Move, Tags, Assign and Complete act on these.
  const targets = selection.filter((task) => task.status === 'open')
  const first = targets[0]
  const popup =
    asking || (chosen !== 'more' && !first) || (chosen === 'assign' && many) ? null : chosen
  const toggle = (p: Popup) => setPopup((c) => (c === p ? null : p))
  const compact = many || selecting

  // On a phone the bar may be short of room: measure it and put the rest in ⋮.
  const width = useWidth(root, narrow && compact)
  const button = narrow ? BUTTON_WIDTH.narrow : BUTTON_WIDTH.wide
  const reserved = button + COMPLETE_GAP + (count.current?.offsetWidth ?? 0)
  const slots = narrow ? barSlots(width, reserved, button) : Number.POSITIVE_INFINITY
  const present = BAR_ORDER.filter((b) => b !== 'assign' || hasAgents)
  const bar = barLayout(present, slots)

  function complete() {
    setPopup(null)
    if (targets.length === 0) return
    playCompletionSound()
    // One after another (§9.3), so a series whose open instances are all selected goes on.
    bulkAction(engine, 'completed', targets.length, (w) => toggleTasks(w, ws, targets))
  }

  function remove() {
    setPopup(null)
    if (asking) list?.cancelDelete()
    else list?.deleteSelection()
  }

  const icons: Record<BarButton, LucideIcon> = {
    when: CalendarClock,
    move: FolderInput,
    tags: TagIcon,
    assign: UserRoundPlus,
    delete: Trash2,
  }
  const labels: Record<BarButton, string> = {
    when: t('toolbar.when'),
    move: t('toolbar.move'),
    tags: t('toolbar.tags'),
    assign: t('assign.toolbar'),
    delete: t('selection.delete'),
  }
  const disabled = (b: BarButton) =>
    b === 'delete' ? selection.length === 0 : !first || (b === 'assign' && many)
  const choose = (b: BarButton) => (b === 'delete' ? remove() : toggle(b))
  const barButton = (b: BarButton) => (
    <ToolbarButton
      key={b}
      icon={icons[b]}
      label={labels[b]}
      disabled={disabled(b)}
      expanded={b === 'delete' ? asking : popup === b}
      onClick={() => choose(b)}
    />
  )

  return (
    <PageToolbar>
      <div className={`toolbar-inner ${compact ? 'selection-tools' : ''}`} ref={root}>
        {selecting && list && <SelectionBar count={selection.length} list={list} />}
        {onNew && !compact && (
          <ToolbarButton icon={CirclePlus} label={t('toolbar.newTask')} onClick={onNew} />
        )}
        {!compact && extra}
        {many && !selecting && (
          <span className="selection-count" aria-live="polite" ref={count}>
            {t('selection.count', { n: selection.length })}
          </span>
        )}
        {compact ? (
          <>
            {bar.shown.map(barButton)}
            {bar.more.length > 0 && (
              <ToolbarButton
                icon={EllipsisVertical}
                label={t('selection.more')}
                expanded={popup === 'more'}
                onClick={() => toggle('more')}
              />
            )}
            <span className="toolbar-complete-gap" aria-hidden="true" />
            <ToolbarButton
              icon={CircleCheck}
              label={t('selection.complete')}
              disabled={targets.length === 0}
              onClick={complete}
            />
          </>
        ) : (
          <>
            {barButton('when')}
            {barButton('move')}
            {barButton('tags')}
            {hasAgents && barButton('assign')}
          </>
        )}
        {!compact && narrow && (
          <ToolbarButton icon={TextSearch} label={t('toolbar.search')} onClick={openSearch} />
        )}
        {popup === 'more' && (
          <Sheet
            label={t('selection.more')}
            role="menu"
            align="center"
            side="above"
            className="toolbar-popover menu"
            onClose={dismiss}
          >
            {bar.more.map((b) => {
              const Icon = icons[b]
              return (
                <button
                  key={b}
                  type="button"
                  role="menuitem"
                  className={`menu-item ${b === 'delete' ? 'danger' : ''}`}
                  disabled={disabled(b)}
                  onClick={() => choose(b)}
                >
                  <Icon size={16} className="menu-icon" aria-hidden="true" />
                  <span className="menu-label">{labels[b]}</span>
                </button>
              )
            })}
          </Sheet>
        )}
        {popup && popup !== 'more' && first && (
          <Sheet
            label={popup === 'assign' ? t('assign.toolbar') : t(`toolbar.${popup}`)}
            align="center"
            side="above"
            className="toolbar-popover"
            onClose={dismiss}
          >
            {popup === 'when' ? (
              <WhenPopup tasks={targets} onDone={() => setPopup(null)} />
            ) : popup === 'move' ? (
              <MoveList task={first} others={targets.slice(1)} onDone={() => setPopup(null)} />
            ) : popup === 'tags' ? (
              <BulkTags tasks={targets} />
            ) : (
              <AssigneeList task={first} onDone={() => setPopup(null)} />
            )}
          </Sheet>
        )}
        {asking && list && (
          <DeleteQuestion
            count={selection.length}
            onCancel={list.cancelDelete}
            onDelete={() => list.deleteSelection(true)}
          />
        )}
      </div>
    </PageToolbar>
  )
}

/** The width of an element while `on`, kept up to date; 0 while off. */
function useWidth(ref: RefObject<HTMLElement | null>, on: boolean): number {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) {
      setWidth(0)
      return
    }
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, on])
  return width
}

/** On a touch screen in selection mode: how many are selected, with Cancel and Done. */
function SelectionBar({ count, list }: { count: number; list: TaskList }) {
  const t = useT()
  return (
    <div className="selection-bar" role="toolbar" aria-label={t('selection.label')}>
      <button type="button" onClick={list.clearSelection}>
        {t('confirm.cancel')}
      </button>
      <span aria-live="polite">{t('selection.count', { n: count })}</span>
      <button type="button" className="selection-done" onClick={list.clearSelection}>
        {t('selection.done')}
      </button>
    </div>
  )
}

/**
 * When for one or more tasks. With several, picking a later date keeps each task's own
 * evening; Today, This Evening and the Evening switch set it for all. Reminder only for a
 * single task.
 */
function WhenPopup({ tasks, onDone }: { tasks: Task[]; onDone: () => void }) {
  const t = useT()
  const engine = useEngine()
  const ws = useWorkspace()
  const task = tasks[0]
  if (!task) return null
  return (
    <>
      <WhenPicker
        when={task.when}
        daypart={task.daypart}
        today={ws.today}
        onChange={(when, daypart, close) => {
          // One snapshot for all of them; the sync engine pushes the changes together. Several
          // at once can be undone from the notice that follows.
          bulkAction(engine, 'rescheduled', tasks.length, (w) => {
            for (const x of tasks) {
              const own = tasks.length > 1 && !close ? x.daypart : daypart
              commitTask(w, ws, x, whenFields(when, own))
            }
          })
          if (close) onDone()
        }}
      />
      {tasks.length === 1 && task.when.kind === 'date' && (
        <>
          <SheetDivider />
          <SheetSection inset title={t('reminder.label')}>
            <ScheduleField
              task={task}
              onChange={(fields) => commitTask(engine, ws, task, fields)}
            />
          </SheetSection>
        </>
      )}
    </>
  )
}
