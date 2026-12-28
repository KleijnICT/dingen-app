import { toCalendarDate } from '@dingen/core'
import {
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from './api.js'
import { useCalendarFeed } from './calendar.js'
import { AreaPage } from './components/AreaPage.js'
import { ListPage } from './components/ListPage.js'
import { LogbookPage } from './components/LogbookPage.js'
import { MoveQuestion } from './components/MoveQuestion.js'
import { ContentHead } from './components/Pane.js'
import { ProjectPage } from './components/ProjectPage.js'
import { ResizeHandle } from './components/ResizeHandle.js'
import { ReviewPage } from './components/ReviewPage.js'
import { Search } from './components/Search.js'
import { Sidebar } from './components/Sidebar.js'
import { MenuButton, SidebarDrawer, useNarrow } from './components/SidebarDrawer.js'
import { SideSlot } from './components/SideSlot.js'
import { PanelSlot } from './components/TaskPanel.js'
import { ShellActions, ToolbarSlot } from './components/Toolbar.js'
import { UndoNoticeView } from './components/UndoNotice.js'
import { UpdateNotice } from './components/UpdateNotice.js'
import {
  type DragData,
  draggedTasks,
  handleDragEnd,
  type MoveQuestion as PendingMove,
} from './dnd.js'
import { focusActive, focusKeyAction } from './focus.js'
import { useT } from './i18n/index.js'
import { LISTS } from './lists.js'
import {
  setFocusMode,
  setSidebarCollapsed,
  setWidth,
  useFocusMode,
  usePanelWidth,
  useSidebarCollapsed,
  useSidebarWidth,
} from './prefs.js'
import { SIDEBAR_LIMITS } from './resize.js'
import { navigate, parseRoute, usePath } from './router.js'
import { Settings } from './Settings.js'
import { settingsTabFromSearch } from './settingsTab.js'
import { type SidebarShape, sidebarRoom, sidebarShape } from './sidebarFold.js'
import { useBuildWorkspace, useEngine, WorkspaceContext } from './store/context.js'
import { initTodaySeen, refreshTodaySeen } from './todaySeen.js'

interface Props {
  user: User
  onSignedOut: () => void
}

/** The window after signing in: sidebar plus the chosen list, project or area. */
export function Shell({ user, onSignedOut }: Props) {
  const engine = useEngine()
  const path = usePath()
  const [today, setToday] = useState(toCalendarDate())
  const [focusSignal, setFocusSignal] = useState(0)
  const ws = useBuildWorkspace(today)
  useCalendarFeed(user.id, today)
  useState(() => initTodaySeen(user))
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshTodaySeen()
    }
    const onOnline = () => void refreshTodaySeen()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [])
  const t = useT()
  const sidebarWidth = useSidebarWidth()
  const panelWidth = usePanelWidth()
  const focusPref = useFocusMode()
  const route = parseRoute(path)
  const [dragging, setDragging] = useState<DragData | null>(null)
  // A drop into another project's group waits for an answer (spec/entities.md §11).
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null)
  const answerMove = useCallback(
    (move: boolean) => {
      if (move) pendingMove?.apply()
      setPendingMove(null)
    },
    [pendingMove],
  )
  const [settingsOpen, setSettingsOpen] = useState(route.kind === 'account')
  // `/account?tab=admin` (the link in a mail to the administrator) opens on that tab.
  const [linkedTab] = useState(() =>
    route.kind === 'account'
      ? settingsTabFromSearch(window.location.search, user.isAdmin === true)
      : undefined,
  )
  const [settingsTab, setSettingsTab] = useState(linkedTab)
  const [searchOpen, setSearchOpen] = useState(false)
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  const [panelSlot, setPanelSlot] = useState<HTMLDivElement | null>(null)
  const [sideSlot, setSideSlot] = useState<HTMLDivElement | null>(null)
  const [crumbSlot, setCrumbSlot] = useState<HTMLDivElement | null>(null)
  const [pageSlot, setPageSlot] = useState<HTMLDivElement | null>(null)
  const head = useMemo(() => ({ crumb: crumbSlot, page: pageSlot }), [crumbSlot, pageSlot])
  const actions = useMemo(() => ({ openSearch: () => setSearchOpen(true) }), [])
  const closeSettings = useCallback(() => {
    setSettingsOpen(false)
    setSettingsTab(undefined)
  }, [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])
  const narrow = useNarrow()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const openDrawer = useCallback(() => setDrawerOpen(true), [])
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const onDragStart = useCallback((e: DragStartEvent) => {
    setDragging((e.active.data.current as DragData | undefined) ?? null)
  }, [])
  const onDragEnd = useCallback(
    (e: DragEndEvent) => {
      setDragging(null)
      setPendingMove(handleDragEnd(engine, ws, e))
    },
    [engine, ws],
  )

  // Choosing a list closes the drawer; so does growing past phone width.
  // biome-ignore lint/correctness/useExhaustiveDependencies: path is the trigger
  useEffect(() => setDrawerOpen(false), [path, narrow])

  // The day changes at midnight; checking once a minute is enough.
  useEffect(() => {
    const timer = setInterval(() => setToday(toCalendarDate()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const list = route.kind === 'list' ? LISTS.find((l) => l.path === route.path) : undefined
  const project = route.kind === 'project' ? ws.projectById.get(route.id) : undefined
  const area = route.kind === 'area' ? ws.areaById.get(route.id) : undefined
  const missing =
    (route.kind === 'list' && !list) ||
    (route.kind === 'project' && !project) ||
    (route.kind === 'area' && !area)

  // Only redirect once the replica is loaded; a project link must survive a fresh page load.
  const redirect = (missing && engine.ready) || route.kind === 'account'
  useEffect(() => {
    if (redirect) navigate('/today')
  }, [redirect])
  const oldReview = route.kind === 'oldReview'
  useEffect(() => {
    if (oldReview) navigate('/review')
  }, [oldReview])

  const onToday = list?.id === 'today'
  const focus = focusActive(focusPref, list?.id)
  // The sidebar folds to a rail of icons when the user asks; in the review it does so by
  // itself and the review list takes its place, unless the user unfolds it there.
  const reviewing = route.kind === 'review' && !narrow
  const collapsedPref = useSidebarCollapsed()
  const [reviewOpen, setReviewOpen] = useState(false)
  // Leaving the review brings back the user's own choice.
  useEffect(() => {
    if (!reviewing) setReviewOpen(false)
  }, [reviewing])
  const shape = sidebarShape({ narrow, reviewing, collapsed: collapsedPref, reviewOpen })
  const railed = shape === 'rail'
  const toggleRail = useCallback(() => {
    if (reviewing) setReviewOpen((open) => !open)
    else setSidebarCollapsed(!collapsedPref)
  }, [reviewing, collapsedPref])
  const sidebarRoomNow = useCallback(() => measureSidebarRoom(shape, reviewing), [shape, reviewing])
  useEffect(() => {
    function onFocusKey(e: KeyboardEvent) {
      const target = e.target instanceof HTMLElement ? e.target : null
      const panel = target?.closest('.task-panel') ?? null
      const popup = target?.closest('[role="dialog"], [role="menu"]')
      const action = focusKeyAction({
        key: e.key,
        modified: e.metaKey || e.ctrlKey || e.altKey,
        // The task list's own handler runs first and marks the keys it used.
        handled:
          e.defaultPrevented ||
          Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')),
        typing: Boolean(target?.closest('input, textarea, select, [contenteditable="true"]')),
        inPopup: Boolean(popup && popup !== panel),
        inPanel: Boolean(panel),
        onToday,
        on: focus,
      })
      if (!action) return
      e.preventDefault()
      setFocusMode(action === 'toggle' ? !focus : false)
    }
    window.addEventListener('keydown', onFocusKey)
    return () => window.removeEventListener('keydown', onFocusKey)
  }, [onToday, focus])

  // [ folds and unfolds the sidebar, like its button; not on phones, nor in focus mode.
  const toggleRailKey = useRef<(() => void) | null>(null)
  toggleRailKey.current = narrow || focus ? null : toggleRail
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      const plain = !typing && !e.metaKey && !e.ctrlKey && !e.altKey
      if (!plain || document.querySelector('[role="dialog"][aria-modal="true"]')) return
      if (e.key === 'n') {
        e.preventDefault()
        setFocusSignal((n) => n + 1)
      }
      if (e.key === '/') {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === '[' && toggleRailKey.current) {
        e.preventDefault()
        toggleRailKey.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  let page: React.ReactNode = null
  if (list?.id === 'logbook') {
    page = <LogbookPage key={list.id} list={list} user={user} focusSignal={focusSignal} />
  } else if (list) page = <ListPage key={list.id} list={list} focusSignal={focusSignal} />
  else if (project) {
    page = <ProjectPage key={project.id} project={project} focusSignal={focusSignal} />
  } else if (area) page = <AreaPage key={area.id} area={area} focusSignal={focusSignal} />
  else if (route.kind === 'review') {
    page = <ReviewPage focusSignal={focusSignal} />
  }

  const sidebar = (
    <Sidebar
      path={path}
      rail={railed}
      onToggleRail={narrow ? undefined : toggleRail}
      status={engine.status}
      onOpenSettings={() => {
        setDrawerOpen(false)
        setSettingsOpen(true)
      }}
    />
  )

  return (
    <WorkspaceContext.Provider value={ws}>
      <ShellActions.Provider value={actions}>
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDragging(null)}
        >
          <div
            className={`app${focus ? ' focus-mode' : ''}${reviewing ? ' reviewing' : ''}${
              railed ? ' railed' : ''
            }`}
            style={
              {
                '--sidebar-width': `${sidebarWidth}px`,
                '--panel-width': `${panelWidth}px`,
              } as CSSProperties
            }
          >
            {narrow ? (
              <SidebarDrawer
                open={drawerOpen}
                onOpen={openDrawer}
                onClose={closeDrawer}
                returnFocus={menuButton}
              >
                {sidebar}
              </SidebarDrawer>
            ) : (
              sidebar
            )}
            {/* Folded, there is nothing to size, except the review list beside the rail. */}
            {!narrow && !focus && (!railed || reviewing) && (
              <ResizeHandle
                className="sidebar-resize"
                label={t(railed ? 'review.resize' : 'nav.resize')}
                width={sidebarWidth}
                limits={SIDEBAR_LIMITS}
                edge="right"
                room={sidebarRoomNow}
                onChange={setSidebarWidth}
              />
            )}
            <main className="content-pane">
              {narrow && (
                <div className="mobile-bar">
                  <MenuButton open={drawerOpen} onOpen={openDrawer} buttonRef={menuButton} />
                </div>
              )}
              {/* The side slot (the review list) runs the full height beside the sidebar; the
                  content and the task panel each have their own head to its right. */}
              <div className="content-row">
                <div className="side-slot" ref={setSideSlot} />
                <div className="content-split">
                  <div className="content-main">
                    {!narrow && (
                      // On a desktop the list's actions live in the content pane's head; on a
                      // phone they stay in the toolbar at the bottom.
                      <div className="pane-head content-head">
                        <div className="content-head-crumb" ref={setCrumbSlot} />
                        <span className="pane-head-space" />
                        <div className="content-head-tools" ref={setToolbar} />
                        <div className="content-head-page" ref={setPageSlot} />
                      </div>
                    )}
                    <div className="content-body">
                      <div className="content">
                        <ToolbarSlot.Provider value={toolbar}>
                          <PanelSlot.Provider value={panelSlot}>
                            <SideSlot.Provider value={sideSlot}>
                              <ContentHead.Provider value={head}>{page}</ContentHead.Provider>
                            </SideSlot.Provider>
                          </PanelSlot.Provider>
                        </ToolbarSlot.Provider>
                      </div>
                    </div>
                    <UndoNoticeView />
                    {narrow && <div className="toolbar" ref={setToolbar} />}
                  </div>
                  <div className="panel-slot" ref={setPanelSlot} />
                </div>
              </div>
            </main>
          </div>
          <DragOverlay dropAnimation={null}>
            {dragging && <DragGhost data={dragging} />}
          </DragOverlay>
        </DndContext>
        {pendingMove && <MoveQuestion question={pendingMove} onAnswer={answerMove} />}
        {settingsOpen && (
          <Settings
            user={user}
            onSignedOut={onSignedOut}
            onClose={closeSettings}
            initialTab={settingsTab}
          />
        )}
        {searchOpen && <Search onClose={closeSearch} />}
        <UpdateNotice />
      </ShellActions.Provider>
    </WorkspaceContext.Provider>
  )
}

/** The element under the pointer wins; otherwise the nearest overlapping one. */
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args)
  const hits = within.length > 0 ? within : rectIntersection(args)
  // A row inside a group beats the group itself.
  const isGroup = (c: (typeof hits)[number]) =>
    (c.data?.droppableContainer?.data?.current as { type?: string } | undefined)?.type === 'group'
  return [...hits].sort((a, b) => Number(isGroup(a)) - Number(isGroup(b)))
}

/** Room for the sidebar's handle: the window, less a task panel open beside the list and the rail. */
function measureSidebarRoom(shape: SidebarShape, reviewing: boolean): number {
  const panel = document.querySelector('.task-panel.side')
  const rail = document.querySelector('.app > .sidebar.rail')
  return sidebarRoom({
    shape,
    reviewing,
    window: window.innerWidth,
    panel: panel?.getBoundingClientRect().width ?? 0,
    rail: rail?.getBoundingClientRect().width ?? 0,
  })
}

function setSidebarWidth(width: number | null): void {
  setWidth('sidebar', width)
}

/** What follows the pointer while dragging: the title, and how many tasks go along. */
function DragGhost({ data }: { data: DragData }) {
  const t = useT()
  const count = data.type === 'task' ? draggedTasks(data.task, data.selection).length : 1
  return (
    <div className="drag-ghost">
      <span className="drag-ghost-title">{ghostTitle(data)}</span>
      {count > 1 && <span className="drag-ghost-count">{t('drag.count', { n: count })}</span>}
    </div>
  )
}

function ghostTitle(d: DragData): string {
  if (d.type === 'task') return d.task.title
  if (d.type === 'project') return d.project.title
  if (d.type === 'checklistItem') return d.item.title
  return d.area.title
}
