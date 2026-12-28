import type { AgentGrant, Change } from '@dingen/core'
import { SYNC_PROTOCOL } from '@dingen/core'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { beforeAll, describe, expect, it } from 'vitest'
import { DingenClient } from './client.js'
import { MemoryTransport } from './memory-transport.js'
import { createMcpServer } from './server.js'

const TODAY = '2026-11-09'
const transport = new MemoryTransport()
const mcp = new Client({ name: 'test', version: '0' })

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await mcp.callTool({ name, arguments: args })
  const text = (res.content as { type: string; text: string }[])[0]?.text ?? ''
  if (res.isError) throw new Error(text)
  return JSON.parse(text)
}

beforeAll(async () => {
  const server = createMcpServer(new DingenClient(transport, { today: () => TODAY }), {
    version: '1.2.3',
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  await mcp.connect(b)
})

describe('mcp', () => {
  it('reports the version and the sync protocol in its server info', () => {
    expect(mcp.getServerVersion()).toMatchObject({
      name: 'dingen',
      version: `1.2.3+protocol.${SYNC_PROTOCOL}`,
    })
  })

  it('reopens a project with reopen_project, by id or title', async () => {
    const project = await call('create_project', { title: 'Schuur is leeg' })
    await call('complete_project', { id: project.id })
    expect(await call('reopen_project', { id: 'schuur is leeg' })).toMatchObject({
      project: project.id,
      status: 'open',
    })
    await expect(call('reopen_project', { id: project.id })).rejects.toThrow(/No completed project/)
    await call('delete_project', { id: project.id })
  })

  it('marks every tool as read-only or not, and the deleting ones as destructive', async () => {
    const { tools } = await mcp.listTools()
    expect(tools).toHaveLength(28)
    const ann = Object.fromEntries(tools.map((t) => [t.name, t.annotations ?? {}]))
    for (const name of [
      'overview',
      'list_tasks',
      'get_task',
      'search',
      'get_activity',
      'review_queue',
    ]) {
      expect(ann[name]).toMatchObject({ readOnlyHint: true })
    }
    for (const name of [
      'delete_task',
      'delete_project',
      'delete_area',
      'delete_heading',
      'delete_tag',
      'convert_task_to_project',
    ]) {
      expect(ann[name]).toMatchObject({ destructiveHint: true })
    }
    for (const tool of tools) {
      const a = ann[tool.name] as { readOnlyHint?: boolean; destructiveHint?: boolean }
      expect(a.readOnlyHint === true || typeof a.destructiveHint === 'boolean').toBe(true)
    }
  })

  it('completes a project and reopens it by id or title (reopen is deprecated but works)', async () => {
    const project = await call('create_project', { title: 'Zolder is opgeruimd' })
    expect(await call('complete_project', { id: project.id })).toMatchObject({
      status: 'completed',
    })
    expect(
      await call('complete_project', { id: 'zolder is opgeruimd', reopen: true }),
    ).toMatchObject({ project: project.id, status: 'open' })
    await expect(call('complete_project', { id: project.id, reopen: true })).rejects.toThrow(
      /No completed project/,
    )
    await call('delete_project', { id: project.id })
  })

  it('starts empty', async () => {
    const o = await call('overview')
    expect(o.counts).toEqual({ inbox: 0, today: 0, upcoming: 0, anytime: 0, someday: 0 })
    expect(o.areas).toEqual([])
  })

  it('captures into the Inbox and refuses unknown tags', async () => {
    const task = await call('create_task', { title: 'Bel de tandarts' })
    expect(task.when).toBe('inbox')
    await expect(call('create_task', { title: 'x', tags: ['nope'] })).rejects.toThrow(/No tag/)
    const inbox = await call('list_tasks', { list: 'inbox' })
    expect(inbox.map((t: { title: string }) => t.title)).toEqual(['Bel de tandarts'])
  })

  it('builds structure and plans a task with a deadline', async () => {
    const area = await call('create_area', { title: 'Werk' })
    const project = await call('create_project', {
      title: 'Website',
      area: 'werk',
      headings: ['Ontwerp'],
    })
    expect(project.area).toBe('Werk')
    expect(project.headings).toHaveLength(1)
    await call('create_tag', { title: 'waiting' })
    const task = await call('create_task', {
      title: 'Offerte sturen',
      project: 'website',
      heading: 'ontwerp',
      when: 'tomorrow',
      deadline: '2026-11-20',
      tags: ['Waiting'],
      checklist: ['Uren tellen', 'Brief schrijven'],
    })
    expect(task).toMatchObject({
      when: '2026-11-10',
      deadline: '2026-11-20',
      project: 'Website',
      heading: 'Ontwerp',
      tags: ['waiting'],
      checklist: '0/2',
    })
    const upcoming = await call('list_tasks', { list: 'upcoming' })
    expect(upcoming).toHaveLength(1)
    const o = await call('overview')
    expect(o.areas[0].id).toBe(area.id)
    expect(o.areas[0].projects[0].openTasks).toBe(1)
  })

  it('leaves the tasks of a project planned for a later date out of Anytime', async () => {
    const project = await call('create_project', { title: 'Verbouwing', when: '2026-11-20' })
    const waiting = await call('create_task', { title: 'Tegels kiezen', project: project.id })
    const dated = await call('create_task', {
      title: 'Aannemer bellen',
      project: project.id,
      when: 'tomorrow',
    })
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id)
    expect(waiting.when).toBe('anytime')
    expect(ids(await call('list_tasks', { list: 'anytime' }))).not.toContain(waiting.id)
    expect(ids(await call('list_tasks', { list: 'upcoming' }))).toContain(dated.id)
    await call('update_project', { id: project.id, when: 'today' })
    expect(ids(await call('list_tasks', { list: 'anytime' }))).toContain(waiting.id)
    await call('delete_project', { id: project.id })
  })

  it('creates an area with icon and colour and rejects unknown ids', async () => {
    const area = await call('create_area', { title: 'Huis', icon: 'home', color: 'green' })
    expect(area).toMatchObject({ icon: 'home', color: 'green' })
    const o = await call('overview', {})
    expect(o.areas.find((x: { id: string }) => x.id === area.id)).toMatchObject({
      icon: 'home',
      color: 'green',
    })
    await expect(call('create_area', { title: 'x', icon: 'nope' })).rejects.toThrow()
  })

  it('updates, moves and completes', async () => {
    const [row] = await call('list_tasks', { project: 'Website' })
    const task = await call('get_task', { id: row.id })
    expect(task.checklistItems).toHaveLength(2)
    const moved = await call('update_task', {
      id: task.id,
      when: 'today',
      area: 'Werk',
      checklist: [{ id: task.checklistItems[0].id, title: 'Alles', done: true }],
    })
    expect(moved.project).toBeUndefined()
    expect(moved.area).toBe('Werk')
    expect(moved.checklist).toBe('1/1')
    expect(moved.checklistItems[0].id).toBe(task.checklistItems[0].id)
    const today = await call('list_tasks', { list: 'today' })
    expect(today.map((t: { id: string }) => t.id)).toEqual([task.id])
    await call('complete_task', { id: task.id })
    const logbook = await call('list_tasks', { list: 'logbook' })
    expect(logbook[0].id).toBe(task.id)
    expect(await call('list_tasks', { list: 'today' })).toEqual([])
  })

  it('keeps the given when while moving a task out of the Inbox', async () => {
    for (const [when, area] of [
      ['someday', 'Werk'],
      ['2030-01-15', 'Werk'],
    ] as const) {
      const task = await call('create_task', { title: `Uit de Inbox ${when}` })
      expect(task.when).toBe('inbox')
      const moved = await call('update_task', { id: task.id, area, when })
      expect(moved.area).toBe(area)
      expect(moved.when).toBe(when)
      await call('delete_task', { id: task.id })
    }
    const plain = await call('create_task', { title: 'Uit de Inbox zonder when' })
    expect((await call('update_task', { id: plain.id, area: 'Werk' })).when).toBe('anytime')
    const stay = await call('create_task', { title: 'Inbox met gebied' })
    expect((await call('update_task', { id: stay.id, area: 'Werk', when: 'inbox' })).when).toBe(
      'anytime',
    )
  })

  it('repeats after completion', async () => {
    const task = await call('create_task', {
      title: 'Planten water geven',
      when: 'today',
      repeat: { unit: 'day', every: 3, basis: 'completion' },
    })
    expect(task.repeats).toBe('every 3 days after completion')
    await call('complete_task', { id: task.id })
    const upcoming = await call('list_tasks', { list: 'upcoming' })
    expect(upcoming.map((t: { title: string; when: string }) => [t.title, t.when])).toEqual([
      ['Planten water geven', '2026-11-12'],
    ])
    const found = await call('search', { query: 'planten' })
    expect(found.tasks).toHaveLength(1)
  })

  it('makes tag names lowercase and finds them case-insensitively', async () => {
    const tag = await call('create_tag', { title: '  Boodschappen   Doen ' })
    expect(tag.title).toBe('boodschappen doen')
    // The same name again (any case) is the same tag, also under a parent.
    expect((await call('create_tag', { title: 'BOODSCHAPPEN doen' })).id).toBe(tag.id)
    const child = await call('create_tag', { title: 'IJs', parent: 'Boodschappen Doen' })
    expect(child).toMatchObject({ title: 'ijs', parent: 'boodschappen doen' })

    const task = await call('create_task', {
      title: 'Naar de markt',
      tags: ['boodschappen DOEN', 'Markt 🧺'],
      createTags: true,
    })
    expect(task.tags).toEqual(['boodschappen doen', 'markt 🧺'])
    const updated = await call('update_task', {
      id: task.id,
      tags: ['Nieuw Label', 'MARKT 🧺'],
      createTags: true,
    })
    expect(updated.tags).toEqual(['nieuw label', 'markt 🧺'])
    const titles = (await call('overview')).tags.map((t: { title: string }) => t.title)
    expect(titles.every((t: string) => t === t.toLocaleLowerCase('nl'))).toBe(true)
    expect(titles.filter((t: string) => t === 'markt 🧺')).toHaveLength(1)
  })

  it('converts a task to a project', async () => {
    const task = await call('create_task', {
      title: 'Nieuwe keuken',
      notes: 'Offertes vergelijken',
      project: 'Website',
      when: '2026-11-12',
      daypart: 'evening',
      deadline: '2026-12-01',
      tags: ['waiting'],
      checklist: ['Opmeten', 'Kiezen', 'Bestellen'],
    })
    const detail = await call('get_task', { id: task.id })
    await call('update_task', {
      id: task.id,
      checklist: detail.checklistItems.map((i: { id: string; title: string }, n: number) => ({
        ...i,
        done: n === 0,
      })),
    })

    const project = await call('convert_task_to_project', { id: task.id })
    expect(project).toMatchObject({
      title: 'Nieuwe keuken',
      notes: 'Offertes vergelijken',
      area: 'Werk',
      status: 'open',
      when: '2026-11-12',
      deadline: '2026-12-01',
      tags: ['waiting'],
      openTasks: 2,
    })
    const tasks = await call('list_tasks', { project: project.id, includeCompleted: true })
    expect(tasks.map((t: { title: string; status: string }) => [t.title, t.status])).toEqual([
      ['Opmeten', 'completed'],
      ['Kiezen', 'open'],
      ['Bestellen', 'open'],
    ])
    await expect(call('get_task', { id: task.id })).rejects.toThrow(/No task/)
  })
})

describe('mcp convert without the right to create a project', () => {
  /** Refuses any push that creates or changes a project, as the server does without `manage`. */
  class ScopedTransport extends MemoryTransport {
    override async push(changes: Change[]) {
      if (changes.some((c) => c.entityType === 'project'))
        throw new Error("Outside this agent's scope: creating a project needs manage")
      return super.push(changes)
    }
  }
  const store = new ScopedTransport()
  const agent = new Client({ name: 'test-scope', version: '0' })

  async function acall(name: string, args: Record<string, unknown> = {}) {
    const res = await agent.callTool({ name, arguments: args })
    const text = (res.content as { type: string; text: string }[])[0]?.text ?? ''
    if (res.isError) throw new Error(text)
    return JSON.parse(text)
  }

  beforeAll(async () => {
    const server = createMcpServer(new DingenClient(store, { today: () => TODAY }))
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    await agent.connect(b)
  })

  it('reports the refusal and leaves the task as it was', async () => {
    const task = await acall('create_task', { title: 'Verbouwing', checklist: ['Plannen'] })
    await expect(acall('convert_task_to_project', { id: task.id })).rejects.toThrow(/scope/)
    expect((await acall('get_task', { id: task.id })).checklistItems).toHaveLength(1)
    expect((await acall('overview')).counts.inbox).toBe(1)
  })
})

describe('mcp reviews', () => {
  const store = new MemoryTransport()
  const claude = new Client({ name: 'test-review', version: '0' })

  async function rcall(name: string, args: Record<string, unknown> = {}) {
    const res = await claude.callTool({ name, arguments: args })
    const text = (res.content as { type: string; text: string }[])[0]?.text ?? ''
    if (res.isError) throw new Error(text)
    return JSON.parse(text)
  }

  beforeAll(async () => {
    const server = createMcpServer(new DingenClient(store, { today: () => TODAY }))
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    await claude.connect(b)
  })

  it('has no review tools of the old step-based review', async () => {
    const names = (await claude.listTools()).tools.map((t) => t.name)
    expect(names).toContain('review_queue')
    expect(names).toContain('mark_reviewed')
    for (const gone of ['start_review', 'get_review', 'complete_review_step', 'complete_review']) {
      expect(names).not.toContain(gone)
    }
  })

  it('lists areas and projects that were never reviewed, with their open tasks', async () => {
    const area = await rcall('create_area', { title: 'Thuis' })
    expect(area).toMatchObject({ title: 'Thuis', reviewEvery: { n: 1, unit: 'week' } })
    const project = await rcall('create_project', { title: 'Zolder opruimen', area: area.id })
    expect(project).toMatchObject({ reviewedAt: null, reviewEvery: { n: 1, unit: 'week' } })
    await rcall('create_task', { title: 'Dozen kopen', project: project.id })
    await rcall('create_task', { title: 'Lamp ophangen', area: area.id })
    const q = await rcall('review_queue')
    expect(q.today).toBe(TODAY)
    expect(q.due).toBe(2)
    expect(q.items.map((i: { kind: string }) => i.kind)).toEqual(['area', 'project'])
    expect(q.items[0]).toMatchObject({ id: area.id, nextReviewOn: TODAY })
    expect(q.items[0].openTasks.map((t: { title: string }) => t.title)).toEqual(['Lamp ophangen'])
    expect(q.items[1]).toMatchObject({ id: project.id, area: 'Thuis' })
    expect(q.items[1].openTasks.map((t: { title: string }) => t.title)).toEqual(['Dozen kopen'])
  })

  it('takes a project or area off the queue with mark_reviewed', async () => {
    const q = await rcall('review_queue')
    const [area, project] = q.items
    await expect(rcall('mark_reviewed', {})).rejects.toThrow(/exactly one/)
    await expect(rcall('mark_reviewed', { project: project.id, area: area.id })).rejects.toThrow(
      /exactly one/,
    )
    const marked = await rcall('mark_reviewed', { project: 'zolder opruimen' })
    expect(marked.reviewed.project).toBe(project.id)
    expect((await rcall('review_queue')).items.map((i: { id: string }) => i.id)).toEqual([area.id])
    await rcall('mark_reviewed', { area: 'Thuis' })
    expect((await rcall('review_queue')).due).toBe(0)
    const o = await rcall('overview')
    expect(o.areas[0].reviewedAt).not.toBeNull()
    expect(o.areas[0].projects[0].reviewedAt).toBe(marked.reviewedAt)
    expect(o.areas[0].projects[0]).not.toHaveProperty('signals')
  })

  it('sets the review frequency on projects and areas', async () => {
    const area = await rcall('create_area', { title: 'Werk', reviewEvery: { n: 1, unit: 'month' } })
    expect(area.reviewEvery).toEqual({ n: 1, unit: 'month' })
    const updated = await rcall('update_area', { id: area.id, reviewEvery: { n: 3, unit: 'day' } })
    expect(updated.reviewEvery).toEqual({ n: 3, unit: 'day' })
    const renamed = await rcall('update_area', { id: area.id, title: 'Werk en zo' })
    expect(renamed).toMatchObject({ title: 'Werk en zo', reviewEvery: { n: 3, unit: 'day' } })
    const project = await rcall('create_project', { title: 'Jaarplan maken', area: area.id })
    const p = await rcall('update_project', {
      id: project.id,
      reviewEvery: { n: 2, unit: 'year' },
    })
    expect(p.reviewEvery).toEqual({ n: 2, unit: 'year' })
    const reset = await rcall('update_project', { id: project.id, reviewEvery: null })
    expect(reset.reviewEvery).toEqual({ n: 1, unit: 'week' })
    await expect(
      rcall('update_project', { id: project.id, reviewEvery: { n: 0, unit: 'week' } }),
    ).rejects.toThrow()
  })

  it('deletes a project with its headings and tasks, and an area with everything in it', async () => {
    const area = await call('create_area', { title: 'Wegdoen' })
    const project = await call('create_project', {
      title: 'Weg ermee',
      area: area.id,
      headings: ['Deel'],
    })
    const inProject = await call('create_task', { title: 'Taak in project', project: project.id })
    const inArea = await call('create_task', { title: 'Taak in gebied', area: area.id })
    await call('delete_project', { id: project.id })
    await expect(call('get_task', { id: inProject.id })).rejects.toThrow()
    await expect(call('delete_project', { id: project.id })).rejects.toThrow(/No project/)
    expect((await call('get_task', { id: inArea.id })).id).toBe(inArea.id)
    await call('delete_area', { id: area.id })
    await expect(call('get_task', { id: inArea.id })).rejects.toThrow()
    const o = await call('overview')
    expect(o.areas.map((a: { id: string }) => a.id)).not.toContain(area.id)
  })
})

describe('mcp headings and tags', () => {
  const store = new MemoryTransport()
  const claude = new Client({ name: 'test-structure', version: '0' })

  async function scall(name: string, args: Record<string, unknown> = {}) {
    const res = await claude.callTool({ name, arguments: args })
    const text = (res.content as { type: string; text: string }[])[0]?.text ?? ''
    if (res.isError) throw new Error(text)
    return JSON.parse(text)
  }

  beforeAll(async () => {
    const server = createMcpServer(new DingenClient(store, { today: () => TODAY }))
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    await claude.connect(b)
  })

  it('renames a heading by id or title, and asks for the project when a title is not unique', async () => {
    const one = await scall('create_project', { title: 'Keuken', headings: ['Kopen', 'Bouwen'] })
    const two = await scall('create_project', { title: 'Badkamer', headings: ['Kopen'] })
    const [kopen] = one.headings
    const task = await scall('create_task', { title: 'Kraan', project: one.id, heading: 'Kopen' })

    await expect(scall('update_heading', { id: 'kopen', title: 'X' })).rejects.toThrow(
      /More than one heading is called "kopen" \(in "Keuken", "Badkamer"\); pass `project`/,
    )
    const renamed = await scall('update_heading', {
      id: 'Kopen',
      project: 'keuken',
      title: '  Inkopen ',
    })
    expect(renamed).toEqual({ id: kopen.id, title: 'Inkopen', project: one.id })
    expect((await scall('get_task', { id: task.id })).heading).toBe('Inkopen')
    expect(
      await scall('update_heading', { id: two.headings[0].id, title: 'Spullen' }),
    ).toMatchObject({ project: two.id, title: 'Spullen' })
    await expect(scall('update_heading', { id: kopen.id, title: '   ' })).rejects.toThrow(
      /needs a title/,
    )
    await expect(
      scall('update_heading', { id: 'Nergens', project: one.id, title: 'X' }),
    ).rejects.toThrow(/No heading "Nergens" in project "Keuken"/)
  })

  it('refuses a title used twice in one project, but takes the id', async () => {
    const p = await scall('create_project', { title: 'Tuin', headings: ['Later', 'Later'] })
    await expect(scall('update_heading', { id: 'later', title: 'Y' })).rejects.toThrow(
      /More than one heading in project "Tuin" is called "later"; use the id/,
    )
    await expect(
      scall('update_heading', { id: 'later', project: 'Tuin', title: 'Y' }),
    ).rejects.toThrow(/use the id/)
    expect((await scall('update_heading', { id: p.headings[1].id, title: 'Ooit' })).title).toBe(
      'Ooit',
    )
  })

  it('deletes a heading and keeps its tasks in the project without a heading', async () => {
    const p = await scall('create_project', { title: 'Verhuizen', headings: ['Inpakken'] })
    const open = await scall('create_task', { title: 'Dozen', project: p.id, heading: 'Inpakken' })
    const done = await scall('create_task', { title: 'Tape', project: p.id, heading: 'Inpakken' })
    await scall('complete_task', { id: done.id })
    const gone = await scall('delete_heading', { id: 'inpakken', project: 'Verhuizen' })
    expect(gone).toEqual({ deleted: p.headings[0].id, project: p.id, tasksKeptWithoutHeading: 2 })
    for (const id of [open.id, done.id]) {
      const t = await scall('get_task', { id })
      expect(t).toMatchObject({ projectId: p.id, headingId: null, project: 'Verhuizen' })
    }
    expect(
      (await scall('overview')).looseProjects.find((x: { id: string }) => x.id === p.id).headings,
    ).toEqual([])
    await expect(scall('delete_heading', { id: p.headings[0].id })).rejects.toThrow(/No heading/)
  })

  it('renames a tag to a normalized name and refuses a name that is taken', async () => {
    const waiting = await scall('create_tag', { title: 'Wachten' })
    await scall('create_tag', { title: 'Thuis' })
    const task = await scall('create_task', { title: 'Pakket', tags: ['wachten'] })
    const renamed = await scall('update_tag', { id: 'WACHTEN', title: '  Wacht   op  ' })
    expect(renamed).toEqual({ id: waiting.id, title: 'wacht op', parent: null })
    expect((await scall('get_task', { id: task.id })).tags).toEqual(['wacht op'])
    await expect(scall('update_tag', { id: waiting.id, title: 'Thuis' })).rejects.toThrow(
      /already called "thuis"/,
    )
    await expect(scall('update_tag', { id: waiting.id, title: '   ' })).rejects.toThrow(
      /needs a name/,
    )
    await expect(scall('update_tag', { id: 'bestaat niet', title: 'x' })).rejects.toThrow(/No tag/)
  })

  it('deletes a tag: it comes off tasks and projects, which stay, and its children move up', async () => {
    const parent = await scall('create_tag', { title: 'Werk' })
    const child = await scall('create_tag', { title: 'Bellen', parent: 'werk' })
    const task = await scall('create_task', { title: 'Offerte', tags: ['werk', 'bellen'] })
    const project = await scall('create_project', { title: 'Klant', tags: ['werk'] })
    const gone = await scall('delete_tag', { id: 'Werk' })
    expect(gone).toEqual({
      deleted: parent.id,
      untaggedTasks: 1,
      untaggedProjects: 1,
      movedToTopLevel: ['bellen'],
    })
    expect((await scall('get_task', { id: task.id })).tagIds).toEqual([child.id])
    const o = await scall('overview')
    expect(o.tags.find((t: { id: string }) => t.id === parent.id)).toBeUndefined()
    expect(o.tags.find((t: { id: string }) => t.id === child.id).parent).toBeNull()
    const p = o.looseProjects.find((x: { id: string }) => x.id === project.id)
    expect(p.tags).toBeUndefined()
    await expect(scall('delete_tag', { id: parent.id })).rejects.toThrow(/No tag/)
  })
})

describe('mcp headings and tags with limited access', () => {
  /** A memory store for an agent with these grants; the server itself is not in this test. */
  class GrantedTransport extends MemoryTransport {
    grantsNow: AgentGrant[] | null = null
    async grants() {
      return this.grantsNow
    }
  }
  const store = new GrantedTransport()
  const agent = new Client({ name: 'test-grants', version: '0' })

  async function gcall(name: string, args: Record<string, unknown> = {}) {
    const res = await agent.callTool({ name, arguments: args })
    const text = (res.content as { type: string; text: string }[])[0]?.text ?? ''
    if (res.isError) throw new Error(text)
    return JSON.parse(text)
  }

  beforeAll(async () => {
    const server = createMcpServer(new DingenClient(store, { today: () => TODAY }))
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    await agent.connect(b)
  })

  it('needs Manage on the project for headings and Manage on Everything for tags', async () => {
    const p = await gcall('create_project', { title: 'Site', headings: ['Ontwerp'] })
    await gcall('create_tag', { title: 'Later' })
    store.grantsNow = [
      { scope: 'project', id: p.id, level: 'edit' },
      { scope: 'all', level: 'edit' },
    ]
    await expect(gcall('update_heading', { id: 'Ontwerp', title: 'X' })).rejects.toThrow(
      /Not allowed: renaming the heading "Ontwerp" needs Manage/,
    )
    await expect(gcall('delete_heading', { id: 'Ontwerp' })).rejects.toThrow(/needs Manage/)
    await expect(gcall('update_tag', { id: 'later', title: 'x' })).rejects.toThrow(
      /needs Manage on Everything/,
    )
    await expect(gcall('delete_tag', { id: 'later' })).rejects.toThrow(/needs Manage on Everything/)

    store.grantsNow = [{ scope: 'project', id: p.id, level: 'manage' }]
    expect((await gcall('update_heading', { id: 'Ontwerp', title: 'Design' })).title).toBe('Design')
    await expect(gcall('delete_tag', { id: 'later' })).rejects.toThrow(/needs Manage on Everything/)
    expect((await gcall('delete_heading', { id: 'Design' })).deleted).toBe(p.headings[0].id)

    store.grantsNow = [{ scope: 'all', level: 'manage' }]
    expect((await gcall('update_tag', { id: 'later', title: 'ooit' })).title).toBe('ooit')
    expect((await gcall('delete_tag', { id: 'ooit' })).untaggedTasks).toBe(0)
  })
})
