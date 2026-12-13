import type { Entity, EntityType, Writer } from '@dingen/core'
import { useSyncExternalStore } from 'react'

/**
 * Undoing an action on a selection (spec/entities.md §11, "Undoing an action on a selection").
 * The action runs through a writer that notes, per record, what each field held before it
 * was first written, and which records it created. Undo writes those values back and
 * deletes what was created: exactly the state before, whatever the action touched (the
 * template of a series, renumbered neighbours, the next instance of a repeating task).
 */

/** How long the notice stays, while the window is in front and nobody is on it. */
export const UNDO_NOTICE_MS = 8000

export type BulkKind = 'completed' | 'canceled' | 'reopened' | 'deleted' | 'moved' | 'rescheduled'

/** A writer whose records can be read back, as the sync engine's can. */
export interface Readable {
  current(entityType: EntityType, entityId: string): Record<string, unknown> | undefined
}

export interface Recording {
  /** Write through this; it passes everything on. */
  writer: Writer
  /** Whether anything was written. */
  changed: () => boolean
  /** Puts back what the writes changed, through the target. */
  undo: () => void
}

const keyOf = (entityType: EntityType, id: string) => `${entityType}:${id}`

export function recordWrites(target: Writer & Readable): Recording {
  const before = new Map<
    string,
    { entityType: EntityType; id: string; fields: Record<string, unknown> }
  >()
  const created = new Map<string, { entityType: EntityType; id: string }>()

  const writer: Writer = {
    create(entityType: EntityType, entity: Entity) {
      target.create(entityType, entity)
      const key = keyOf(entityType, entity.id)
      if (!before.has(key)) created.set(key, { entityType, id: entity.id })
    },
    mutate(entityType, id, fields) {
      const key = keyOf(entityType, id)
      // A record this action made is deleted again; what it held in between does not matter.
      if (!created.has(key)) {
        const current = target.current(entityType, id)
        const entry = before.get(key) ?? { entityType, id, fields: {} }
        for (const field of Object.keys(fields)) {
          if (field in entry.fields || !current || !(field in current)) continue
          entry.fields[field] = structuredClone(current[field])
        }
        before.set(key, entry)
      }
      target.mutate(entityType, id, fields)
    },
  }

  return {
    writer,
    changed: () => before.size > 0 || created.size > 0,
    undo() {
      for (const { entityType, id } of created.values()) {
        target.mutate(entityType, id, { deleted: true })
      }
      for (const { entityType, id, fields } of before.values()) {
        if (Object.keys(fields).length > 0) target.mutate(entityType, id, fields)
      }
    },
  }
}

export interface UndoNotice {
  /** New for every notice, so the view restarts its time. */
  id: number
  kind: BulkKind
  count: number
  undo: () => void
}

let notice: UndoNotice | null = null
let lastId = 0
const listeners = new Set<() => void>()

function set(next: UndoNotice | null): void {
  notice = next
  for (const listener of listeners) listener()
}

/**
 * Runs an action on a selection of `count` tasks and offers to undo it. With fewer than two
 * tasks it only runs: one task has its own undo (the checkbox). A newer notice replaces the
 * one before; only the latest action can be undone.
 */
export function bulkAction(
  engine: Writer & Readable,
  kind: BulkKind,
  count: number,
  run: (writer: Writer) => void,
): void {
  if (count < 2) {
    run(engine)
    return
  }
  const recording = recordWrites(engine)
  run(recording.writer)
  if (!recording.changed()) return
  lastId += 1
  set({ id: lastId, kind, count, undo: recording.undo })
}

/** Undo for the notice that shows, then it goes. */
export function undoLatest(): void {
  const current = notice
  if (!current) return
  set(null)
  current.undo()
}

/** Closes the notice without undoing; only the notice with this id, so a newer one stays. */
export function dismissNotice(id?: number): void {
  if (notice && (id === undefined || notice.id === id)) set(null)
}

export function currentNotice(): UndoNotice | null {
  return notice
}

export function useUndoNotice(): UndoNotice | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    currentNotice,
    () => null,
  )
}
