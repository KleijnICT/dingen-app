import { readFileSync } from 'node:fs'
import {
  buildSnapshot,
  type Entity,
  type EntityType,
  type MoveTarget,
  type Writer,
} from '@dingen/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { moveTasks } from './taskActions.js'

/**
 * The moving cases of the conformance set (spec/conformance/actions.json), run through the web
 * app's own `moveTasks`: the path that dragging and the Move menu take. Among them the cases of
 * spec/entities.md §9: moving the open instance of a repeating task moves its series.
 */

interface MoveCase {
  name: string
  op: string
  input: {
    now: string
    today: string
    tasks: never[]
    projects: never[]
    areas: never[]
    headings: never[]
    tags: never[]
    checklist: never[]
    action: { kind: 'moveTask'; taskId: string; target: MoveTarget }
  }
  expected: unknown[]
}

const file = new URL('../../../spec/conformance/actions.json', import.meta.url)
const cases = (JSON.parse(readFileSync(file, 'utf8')) as { cases: MoveCase[] }).cases.filter(
  (c) => c.op === 'moveTask',
)

afterEach(() => {
  vi.useRealTimers()
})

describe('moving, as the conformance set says', () => {
  it('has the cases of a repeating series', () => {
    expect(cases.filter((c) => c.name.startsWith('move a repeating task:')).length).toBe(10)
  })

  for (const c of cases) {
    it(c.name, () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(c.input.now))
      const ws = buildSnapshot(c.input.today, c.input)
      const writes: unknown[] = []
      const writer: Writer = {
        create: (entityType: EntityType, entity: Entity) =>
          writes.push({ write: 'create', entityType, entity }),
        mutate: (entityType, entityId, fields) =>
          writes.push({ write: 'change', entityType, entityId, fields }),
      }
      const task = ws.tasks.find((t) => t.id === c.input.action.taskId)
      if (!task) throw new Error(`No task ${c.input.action.taskId}`)
      moveTasks(writer, ws, [task], c.input.action.target)
      expect(JSON.parse(JSON.stringify(writes))).toEqual(c.expected)
    })
  }
})
