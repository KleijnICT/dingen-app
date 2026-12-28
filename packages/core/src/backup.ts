import { z } from 'zod'
import { type EntityType, entitySchemas } from './entities.js'
import { type Clock, TIMESTAMP_PATTERN, type Timestamp } from './hlc.js'
import type { SpaceKind } from './protocol.js'
import { applyChange, type EntityRecord } from './sync.js'
import { planTagCleanup } from './tagCleanup.js'
import { normalizeTagTitle } from './tags.js'

/**
 * A back-up in a file, without a server (spec/standalone.md §4), and the file that links a
 * stand-alone replica to an account (§5). The file is the export format of api.md §5.9, so
 * files go both ways between apps and servers.
 */

export const EXPORT_FORMAT = 'dingen-export'
/** The file format this package writes and reads (api.md §5.9). */
export const EXPORT_VERSION = 3
/** The order of the entity types in the file: containers first, then what is in them. */
export const EXPORT_TYPES = ['area', 'project', 'heading', 'task', 'checklistItem', 'tag'] as const

/** A record of a replica: the entity with its field timestamps, and the space it lives in. */
export interface ReplicaRecord extends EntityRecord {
  spaceId: string
}

export interface ExportRecord {
  id: string
  spaceId: string
  data: Record<string, unknown>
  fieldTs: Record<string, Timestamp>
}

export interface ExportSpace {
  id: string
  kind: SpaceKind
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT
  version: typeof EXPORT_VERSION
  appVersion: string
  exportedAt: string
  /** The spaces in the file, the personal space first. */
  spaces: ExportSpace[]
  entities: Record<EntityType, ExportRecord[]>
}

export interface ExportOptions {
  /** The version of the app that writes the file. */
  appVersion: string
  /** An instant (ISO 8601). */
  exportedAt: string
  /**
   * The spaces to write, the personal space first. Stand-alone that is the local personal space
   * only; a linked replica gives its personal space and the shared spaces the user owns.
   * Records in other spaces are left out.
   */
  spaces: ExportSpace[]
}

function emptyEntities(): Record<EntityType, ExportRecord[]> {
  return { area: [], project: [], heading: [], task: [], checklistItem: [], tag: [] }
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

function write(
  records: readonly ReplicaRecord[],
  options: ExportOptions,
  withTombstones: boolean,
): ExportFile {
  const personal = options.spaces.filter((s) => s.kind === 'personal')
  const spaces = [...personal, ...options.spaces.filter((s) => s.kind !== 'personal')]
  const inFile = new Set(spaces.map((s) => s.id))
  const entities = emptyEntities()
  for (const rec of records) {
    if (!inFile.has(rec.spaceId)) continue
    if (rec.data.deleted === true && !withTombstones) continue
    entities[rec.entityType]?.push({
      id: rec.id,
      spaceId: rec.spaceId,
      data: rec.data,
      fieldTs: rec.fieldTs,
    })
  }
  for (const list of Object.values(entities)) list.sort(byId)
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    appVersion: options.appVersion,
    exportedAt: options.exportedAt,
    spaces,
    entities,
  }
}

/** The back-up file of a replica (standalone.md §4.1): its live records, as `GET /api/export`. */
export function exportFile(records: readonly ReplicaRecord[], options: ExportOptions): ExportFile {
  return write(records, options, false)
}

/**
 * The file that links a replica to an account (standalone.md §5.3, step 4): as the back-up,
 * plus the tombstones when the replica was ever linked (a copy, §7). A replica that was always
 * stand-alone leaves them out: those entities never existed anywhere else.
 */
export function linkFile(
  records: readonly ReplicaRecord[],
  options: ExportOptions & { linked: boolean },
): ExportFile {
  return write(records, options, options.linked)
}

// --- reading a file ---

const RecordShape = z.object({
  id: z.string(),
  spaceId: z.string().min(1).optional(),
  data: z.record(z.string(), z.unknown()),
  fieldTs: z.record(z.string(), z.string().regex(TIMESTAMP_PATTERN)),
})

const Envelope = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.number(),
  appVersion: z.string().optional(),
  exportedAt: z.string().optional(),
  spaces: z.array(z.object({ id: z.string().min(1), kind: z.enum(['personal', 'shared']) })),
  entities: z.object({
    area: z.array(RecordShape).default([]),
    project: z.array(RecordShape).default([]),
    heading: z.array(RecordShape).default([]),
    task: z.array(RecordShape).default([]),
    checklistItem: z.array(RecordShape).default([]),
    tag: z.array(RecordShape).default([]),
    /** Step-by-step reviews in files from before 1.0.0-beta.1: accepted and left out. */
    review: z.array(z.unknown()).optional(),
  }),
})

export interface ImportCounts {
  created: number
  updated: number
  unchanged: number
  skipped: number
}

export type ImportResult =
  | {
      ok: true
      /** The whole replica after the import, per type in file order, each sorted by id. */
      records: ReplicaRecord[]
      counts: Record<EntityType, ImportCounts>
      total: ImportCounts
    }
  | { ok: false; issues: string[] }

export interface ImportOptions {
  /** The space every new record goes to: stand-alone, the local personal space. */
  spaceId: string
  /** The app's clock, for the edits that merge tags with the same name. */
  clock: Clock
}

const MAX_ISSUES = 20

type Parsed = {
  type: EntityType
  id: string
  data: Record<string, unknown>
  fieldTs: Record<string, string>
}

/** Checks a whole file, as the server does (api.md §5.10). Format version 3 only. */
function parse(input: unknown): { ok: true; records: Parsed[] } | { ok: false; issues: string[] } {
  const envelope = Envelope.safeParse(input)
  if (!envelope.success) {
    return {
      ok: false,
      issues: envelope.error.issues
        .slice(0, MAX_ISSUES)
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    }
  }
  const file = envelope.data
  if (file.version !== EXPORT_VERSION) {
    return {
      ok: false,
      issues: [`version: format ${file.version} is read by a server, not by the app`],
    }
  }
  const issues: string[] = []
  const spaceIds = new Set<string>()
  for (const [index, space] of file.spaces.entries()) {
    if (spaceIds.has(space.id)) issues.push(`spaces[${index}]: id ${space.id} twice`)
    spaceIds.add(space.id)
  }
  if (file.spaces.filter((s) => s.kind === 'personal').length > 1) {
    issues.push('spaces: more than one personal space')
  }
  const records: Parsed[] = []
  const seen = new Set<string>()
  for (const type of EXPORT_TYPES) {
    for (const [index, rec] of file.entities[type].entries()) {
      const where = `${type}[${index}]`
      if (rec.spaceId !== undefined && !spaceIds.has(rec.spaceId)) {
        issues.push(`${where}: unknown space ${rec.spaceId}`)
      }
      const key = `${type}:${rec.id}`
      if (seen.has(key)) issues.push(`${where}: id ${rec.id} twice`)
      seen.add(key)
      if (rec.data.id !== rec.id) issues.push(`${where}: data.id differs from id`)
      const valid = entitySchemas[type].strict().safeParse(rec.data)
      if (!valid.success) {
        for (const i of valid.error.issues) {
          issues.push(`${where}.${i.path.join('.') || '(root)'}: ${i.message}`)
        }
      }
      for (const field of Object.keys(rec.data)) {
        if (field !== 'id' && !rec.fieldTs[field])
          issues.push(`${where}: no timestamp for ${field}`)
      }
      const data =
        type === 'tag' && typeof rec.data.title === 'string'
          ? { ...rec.data, title: normalizeTagTitle(rec.data.title) }
          : rec.data
      records.push({ type, id: rec.id, data, fieldTs: rec.fieldTs })
    }
  }
  if (issues.length > 0) return { ok: false, issues: issues.slice(0, MAX_ISSUES) }
  return { ok: true, records }
}

const key = (type: EntityType, id: string) => `${type}:${id}`
const typeRank = (type: EntityType) => EXPORT_TYPES.indexOf(type)

function sorted(records: Iterable<ReplicaRecord>): ReplicaRecord[] {
  return [...records].sort((a, b) => typeRank(a.entityType) - typeRank(b.entityType) || byId(a, b))
}

/**
 * Reads a file into a replica, on the device (standalone.md §4.2). Every field of the file is
 * merged with "last writer wins" on its own timestamp, so the same file twice changes nothing.
 * Every space of the file maps to `spaceId`. Then tags with the same name under the same parent
 * become one tag, as the server does after an import; those edits are stamped by `clock`.
 * A file with a problem changes nothing.
 */
export function importFile(
  records: readonly ReplicaRecord[],
  file: unknown,
  options: ImportOptions,
): ImportResult {
  const parsed = parse(file)
  if (!parsed.ok) return parsed
  const replica = new Map(records.map((r) => [key(r.entityType, r.id), r]))
  const counts = Object.fromEntries(
    EXPORT_TYPES.map((t) => [t, { created: 0, updated: 0, unchanged: 0, skipped: 0 }]),
  ) as Record<EntityType, ImportCounts>

  for (const incoming of parsed.records) {
    const k = key(incoming.type, incoming.id)
    const existing = replica.get(k)
    const next: ReplicaRecord = existing
      ? { ...existing, data: { ...existing.data }, fieldTs: { ...existing.fieldTs } }
      : {
          entityType: incoming.type,
          id: incoming.id,
          spaceId: options.spaceId,
          data: { id: incoming.id },
          fieldTs: {},
        }
    let changed = false
    for (const [field, value] of Object.entries(incoming.data)) {
      if (field === 'id') continue
      const ts = incoming.fieldTs[field] as string
      const current = next.fieldTs[field]
      if (current === undefined || ts > current) {
        next.data[field] = value
        next.fieldTs[field] = ts
        changed = true
      }
    }
    const bucket = counts[incoming.type]
    if (!existing) bucket.created += 1
    else if (changed) bucket.updated += 1
    else bucket.unchanged += 1
    if (changed || !existing) replica.set(k, next)
  }

  mergeTags(replica, options.clock)

  const total = { created: 0, updated: 0, unchanged: 0, skipped: 0 }
  for (const c of Object.values(counts)) {
    total.created += c.created
    total.updated += c.updated
    total.unchanged += c.unchanged
  }
  return { ok: true, records: sorted(replica.values()), counts, total }
}

/** Tags with the same name under the same parent become one: the oldest stays (tagCleanup.ts). */
function mergeTags(replica: Map<string, ReplicaRecord>, clock: Clock): void {
  const live = (type: EntityType) =>
    sorted(replica.values()).filter((r) => r.entityType === type && r.data.deleted !== true)
  const tags = live('tag')
  const plan = planTagCleanup(
    tags.map((r) => ({
      id: r.id,
      title: typeof r.data.title === 'string' ? r.data.title : '',
      parentId: typeof r.data.parentId === 'string' ? r.data.parentId : null,
      createdAt: typeof r.data.createdAt === 'string' ? r.data.createdAt : '',
    })),
  )
  if (plan.updates.size === 0 && plan.merged.size === 0) return
  const writes: { rec: ReplicaRecord; fields: Record<string, unknown> }[] = []
  for (const tag of tags) {
    const fields = plan.updates.get(tag.id)
    if (fields) writes.push({ rec: tag, fields })
  }
  for (const rec of [...live('project'), ...live('task')]) {
    const tagIds = Array.isArray(rec.data.tagIds) ? (rec.data.tagIds as string[]) : []
    if (!tagIds.some((id) => plan.merged.has(id))) continue
    writes.push({
      rec,
      fields: { tagIds: [...new Set(tagIds.map((id) => plan.merged.get(id) ?? id))] },
    })
  }
  for (const tag of tags)
    if (plan.merged.has(tag.id)) writes.push({ rec: tag, fields: { deleted: true } })

  for (const rec of replica.values()) for (const ts of Object.values(rec.fieldTs)) clock.receive(ts)
  for (const { rec, fields } of writes) {
    const k = key(rec.entityType, rec.id)
    const current = replica.get(k) as ReplicaRecord
    const next = applyChange(current, {
      id: rec.id,
      entityType: rec.entityType,
      entityId: rec.id,
      fields,
      ts: clock.now(),
      clientId: clock.clientId,
    })
    replica.set(k, { ...next, spaceId: current.spaceId })
  }
}

// --- new ids for a copy ---

/** The fields that refer to another entity, per type. `tagIds` is a list of tag ids. */
const REFERENCES: Record<EntityType, readonly string[]> = {
  area: [],
  project: ['areaId'],
  heading: ['projectId'],
  task: ['projectId', 'headingId', 'areaId', 'templateId'],
  checklistItem: ['taskId'],
  tag: ['parentId'],
}

/**
 * Gives every live entity of a replica a new id and changes every reference with it
 * (standalone.md §7): before a copy is linked to another account on the same server. `ids`
 * are the new ids, taken in file order (per type as in the file, each by old id); there must
 * be one per live record. Tombstones are left out: they refer to nothing any more. A
 * reference to an entity that is not in the replica stays as it is. Field timestamps stay.
 */
export function reId(records: readonly ReplicaRecord[], ids: readonly string[]): ReplicaRecord[] {
  const live = sorted(records).filter((r) => r.data.deleted !== true)
  if (ids.length < live.length) throw new Error(`reId: ${live.length} ids needed`)
  const map = new Map<string, string>()
  live.forEach((r, i) => {
    map.set(key(r.entityType, r.id), ids[i] as string)
  })
  const target: Record<string, EntityType> = {
    areaId: 'area',
    projectId: 'project',
    headingId: 'heading',
    templateId: 'task',
    taskId: 'task',
    parentId: 'tag',
  }
  const out = live.map((r) => {
    const id = map.get(key(r.entityType, r.id)) as string
    const data: Record<string, unknown> = { ...r.data, id }
    for (const field of REFERENCES[r.entityType]) {
      const ref = data[field]
      if (typeof ref === 'string')
        data[field] = map.get(key(target[field] as EntityType, ref)) ?? ref
    }
    if (Array.isArray(data.tagIds)) {
      data.tagIds = (data.tagIds as string[]).map((t) => map.get(key('tag', t)) ?? t)
    }
    return { ...r, id, data, fieldTs: { ...r.fieldTs } }
  })
  return sorted(out)
}
