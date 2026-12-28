import { normalizeTagTitle } from './tags.js'

/**
 * Tags with the same name become one (plan 23, decision 4b; standalone.md §4.2). Used by the
 * server after an import and by its one-time data migration, and by a stand-alone app after a
 * local import.
 */

export interface TagRow {
  id: string
  title: string
  parentId: string | null
  createdAt: string
}

export interface TagCleanup {
  /** Tags that stay but change: a lowercase title and/or a new parent. */
  updates: Map<string, { title?: string; parentId?: string | null }>
  /** Removed tag id → the tag that stays in its place. */
  merged: Map<string, string>
}

const oldestFirst = (a: TagRow, b: TagRow) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1

/**
 * Which tags of one space change (pure). Tags merge when their normalized
 * titles are equal and their parents are the same after merging, so merging
 * two parents can make their children equal too; repeated until stable.
 */
export function planTagCleanup(tags: TagRow[]): TagCleanup {
  const merged = new Map<string, string>()
  const keeperOf = (id: string): string => {
    let current = id
    for (let next = merged.get(current); next; next = merged.get(current)) current = next
    return current
  }
  const ordered = [...tags].sort(oldestFirst)
  for (let changed = true; changed; ) {
    changed = false
    const seen = new Map<string, string>()
    for (const tag of ordered) {
      if (merged.has(tag.id)) continue
      const title = normalizeTagTitle(tag.title)
      if (!title) continue
      const key = `${tag.parentId ? keeperOf(tag.parentId) : ''}\u0000${title}`
      const keeper = seen.get(key)
      if (keeper) {
        merged.set(tag.id, keeper)
        changed = true
      } else {
        seen.set(key, tag.id)
      }
    }
  }

  const updates: TagCleanup['updates'] = new Map()
  for (const tag of tags) {
    if (merged.has(tag.id)) continue
    const fields: { title?: string; parentId?: string | null } = {}
    const title = normalizeTagTitle(tag.title)
    if (title && title !== tag.title) fields.title = title
    if (tag.parentId && merged.has(tag.parentId)) {
      const parent = keeperOf(tag.parentId)
      fields.parentId = parent === tag.id ? null : parent
    }
    if (Object.keys(fields).length > 0) updates.set(tag.id, fields)
  }
  // Report each removed tag with its final keeper.
  for (const id of merged.keys()) merged.set(id, keeperOf(id))
  return { updates, merged }
}
