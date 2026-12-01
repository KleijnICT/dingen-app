import type { Task } from '@dingen/core'
import {
  CalendarClock,
  CirclePlus,
  FolderInput,
  type LucideIcon,
  Tag as TagIcon,
  TextSearch,
  Trash2,
  UserRoundPlus,
} from 'lucide-react'
import { createContext, type ReactNode, useContext, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAgents } from '../agents.js'
import { useT } from '../i18n/index.js'
import { useEngine, useWorkspace } from '../store/context.js'
import { commitTask, whenFields } from '../taskActions.js'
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

type Popup = 'when' | 'move' | 'tags' | 'assign'

/**
 * The bar under a list of tasks: new, plan, move, tag and search. With several tasks
 * selected, When, Move and Tags act on all the open ones among them, the bar says how many
 * are selected and a Delete button joins in (Backspace does the same).
 */
export function TaskToolbar({ onNew, extra, list }: TaskToolbarProps) {
  const t = useT()
  const { openSearch } = useContext(ShellActions)
  // On a desktop Search sits in the sidebar's head; on a phone it stays in this bar.
  const narrow = useNarrow()
  const [chosen, setPopup] = useState<Popup | null>(null)
  // Assigning only shows once there is an agent to assign to.
  const hasAgents = useAgents().length > 0
  const root = useRef<HTMLDivElement>(null)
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
  // The open tasks among the selection; When, Move, Tags and Assign act on these.
  const targets = selection.filter((task) => task.status === 'open')
  const first = targets[0]
  const popup = asking || !first || (chosen === 'assign' && many) ? null : chosen
  const toggle = (p: Popup) => setPopup((c) => (c === p ? null : p))
  const compact = many || selecting

  return (
    <PageToolbar>
      <div className="toolbar-inner" ref={root}>
        {selecting && list && <SelectionBar count={selection.length} list={list} />}
        {onNew && !compact && (
          <ToolbarButton icon={CirclePlus} label={t('toolbar.newTask')} onClick={onNew} />
        )}
        {!compact && extra}
        {many && !selecting && (
          <span className="selection-count" aria-live="polite">
            {t('selection.count', { n: selection.length })}
          </span>
        )}
        <ToolbarButton
          icon={CalendarClock}
          label={t('toolbar.when')}
          disabled={!first}
          expanded={popup === 'when'}
          onClick={() => toggle('when')}
        />
        <ToolbarButton
          icon={FolderInput}
          label={t('toolbar.move')}
          disabled={!first}
          expanded={popup === 'move'}
          onClick={() => toggle('move')}
        />
        <ToolbarButton
          icon={TagIcon}
          label={t('toolbar.tags')}
          disabled={!first}
          expanded={popup === 'tags'}
          onClick={() => toggle('tags')}
        />
        {hasAgents && (
          <ToolbarButton
            icon={UserRoundPlus}
            label={t('assign.toolbar')}
            disabled={!first || many}
            expanded={popup === 'assign'}
            onClick={() => toggle('assign')}
          />
        )}
        {compact && list && (
          <ToolbarButton
            icon={Trash2}
            label={t('selection.delete')}
            disabled={selection.length === 0}
            expanded={asking}
            onClick={() => {
              setPopup(null)
              if (asking) list.cancelDelete()
              else list.deleteSelection()
            }}
          />
        )}
        {!compact && narrow && (
          <ToolbarButton icon={TextSearch} label={t('toolbar.search')} onClick={openSearch} />
        )}
        {popup && first && (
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
          // One snapshot for all of them; the sync engine pushes the changes together.
          for (const x of tasks) {
            const own = tasks.length > 1 && !close ? x.daypart : daypart
            commitTask(engine, ws, x, whenFields(when, own))
          }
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
