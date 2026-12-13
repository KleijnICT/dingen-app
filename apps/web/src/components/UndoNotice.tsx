import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/index.js'
import { dismissNotice, UNDO_NOTICE_MS, undoLatest, useUndoNotice } from '../undo.js'

/**
 * The notice after an action on a selection: "9 tasks completed · Undo" (spec/entities.md
 * §11). It stays `UNDO_NOTICE_MS`, counted only while the window is in front and nobody has
 * the pointer or the focus on it. ⌘Z or Ctrl+Z is Undo while it shows, outside text fields.
 */
export function UndoNoticeView() {
  const t = useT()
  const notice = useUndoNotice()
  const [held, setHeld] = useState({ pointer: false, focus: false, hidden: false })
  const root = useRef<HTMLDivElement>(null)
  const paused = held.pointer || held.focus || held.hidden

  // A new notice starts with the full time and is not held by the one before.
  const id = notice?.id
  const left = useRef(UNDO_NOTICE_MS)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the id is what restarts it
  useEffect(() => {
    left.current = UNDO_NOTICE_MS
    setHeld((h) => ({ ...h, pointer: false, focus: false }))
  }, [id])

  useEffect(() => {
    if (id === undefined || paused) return
    const started = Date.now()
    const timer = setTimeout(() => dismissNotice(id), left.current)
    return () => {
      clearTimeout(timer)
      left.current = Math.max(0, left.current - (Date.now() - started))
    }
  }, [id, paused])

  useEffect(() => {
    const onVisible = () => setHeld((h) => ({ ...h, hidden: document.hidden }))
    onVisible()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    if (id === undefined) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return
      const target = e.target instanceof HTMLElement ? e.target : null
      if (isUndoKey(e) && !target?.closest('input, textarea, select, [contenteditable="true"]')) {
        e.preventDefault()
        undoLatest()
      } else if (e.key === 'Escape' && target && root.current?.contains(target)) {
        e.preventDefault()
        dismissNotice(id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [id])

  return (
    <div className="undo-anchor" role="status" aria-live="polite">
      {notice && (
        // biome-ignore lint/a11y/noStaticElementInteractions: hovering only pauses its time
        <div
          ref={root}
          className="undo-notice"
          onPointerEnter={() => setHeld((h) => ({ ...h, pointer: true }))}
          onPointerLeave={() => setHeld((h) => ({ ...h, pointer: false }))}
          onFocus={() => setHeld((h) => ({ ...h, focus: true }))}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setHeld((h) => ({ ...h, focus: false }))
            }
          }}
        >
          <span className="undo-notice-text">{t(`undo.${notice.kind}`, { n: notice.count })}</span>
          <button type="button" className="undo-notice-undo" onClick={undoLatest}>
            {t('undo.button')}
          </button>
          <button
            type="button"
            className="icon-button small undo-notice-close"
            aria-label={t('undo.close')}
            onClick={() => dismissNotice(notice.id)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}

/** ⌘Z on a Mac, Ctrl+Z elsewhere; not with Shift (that is redo). */
export function isUndoKey(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
): boolean {
  return e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey
}
