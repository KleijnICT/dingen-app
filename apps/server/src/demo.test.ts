import {
  type Area,
  addDays,
  type CalendarEventsResponse,
  type ChecklistItem,
  entitySchemas,
  type Heading,
  isDueForReview,
  type Project,
  type Tag,
  type Task,
  views,
} from '@dingen/core'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentService } from './agents/service.js'
import { createApp } from './app.js'
import { openDatabase } from './db.js'
import { DEMO_ACCOUNTS } from './demo/accounts.js'
import { DEMO_CALENDARS, demoFetchFeed } from './demo/calendar.js'
import { buildDemoSet } from './demo/dataset.js'
import { resetToDemo } from './demo/seed.js'
import { todayIn } from './demo/time.js'
import { changes, users } from './schema.js'
import { SyncService } from './sync.js'

const timezone = 'Europe/Amsterdam'
const now = new Date('2026-11-12T10:30:00Z')
const today = todayIn(timezone, now)

const opened: { close: () => void }[] = []
afterEach(() => {
  for (const db of opened.splice(0)) db.close()
})

function freshDb() {
  const database = openDatabase(':memory:')
  opened.push(database)
  return database
}

interface Lists {
  tasks: Task[]
  projects: Project[]
  areas: Area[]
  headings: Heading[]
  tags: Tag[]
  checklist: ChecklistItem[]
}

function listsOf(sync: SyncService, userId: string): Lists {
  const { entities } = sync.snapshot(userId)
  const of = <T>(type: string) =>
    entities.filter((e) => e.entityType === type).map((e) => e.data as T)
  return {
    tasks: of<Task>('task'),
    projects: of<Project>('project'),
    areas: of<Area>('area'),
    headings: of<Heading>('heading'),
    tags: of<Tag>('tag'),
    checklist: of<ChecklistItem>('checklistItem'),
  }
}

describe('demo set', () => {
  it('builds only valid entities with unique ids', () => {
    const set = buildDemoSet({ now, timezone, today })
    for (const records of Object.values(set)) {
      const ids = new Set<string>()
      for (const r of records) {
        expect(entitySchemas[r.entityType].strict().safeParse(r.data).success).toBe(true)
        expect(ids.has(`${r.entityType}:${r.id}`)).toBe(false)
        ids.add(`${r.entityType}:${r.id}`)
        for (const field of Object.keys(r.data)) {
          if (field !== 'id') expect(r.fieldTs[field]).toBeTruthy()
        }
      }
    }
  })

  it('never puts a completion or creation in the future', () => {
    for (const records of Object.values(buildDemoSet({ now, timezone, today }))) {
      for (const r of records) {
        for (const field of ['createdAt', 'completedAt', 'reviewedAt']) {
          const value = r.data[field]
          if (typeof value === 'string') expect(Date.parse(value)).toBeLessThan(now.getTime())
        }
      }
    }
  })

  it('fills every list for Sam and has some projects and areas due for review', async () => {
    const { db } = freshDb()
    const result = await resetToDemo(db, { timezone, now })
    const sam = result.users.find((u) => u.email === 'sam@example.com')
    expect(sam).toBeDefined()
    const ws = listsOf(new SyncService(db), sam?.id as string)

    const live = views.available(
      ws.tasks.filter((t) => t.repeat === null),
      ws.projects,
    )
    const inbox = views.inbox(live)
    expect(inbox.length).toBeGreaterThanOrEqual(5)
    expect(inbox.length).toBeLessThanOrEqual(7)

    const todayList = views.today(views.notInWaitingProject(live, ws.projects, today), today)
    expect(todayList.filter((t) => t.daypart !== 'evening').length).toBeGreaterThanOrEqual(4)
    expect(todayList.filter((t) => t.daypart === 'evening').length).toBeGreaterThanOrEqual(2)

    const upcoming = views.upcoming(live, today)
    expect(upcoming.length).toBeGreaterThanOrEqual(8)
    expect(upcoming.some((t) => t.time !== null && t.reminder !== null)).toBe(true)

    expect(views.anytime(live, today).length).toBeGreaterThanOrEqual(10)
    expect(views.someday(live).length).toBeGreaterThanOrEqual(2)
    expect(ws.projects.filter(views.isSomeday).length).toBeGreaterThanOrEqual(2)

    const logbook = views.logbook(ws.tasks)
    expect(logbook.length).toBeGreaterThanOrEqual(15)
    expect(ws.projects.filter(views.isLogbook)).toHaveLength(1)

    expect(views.openAreas(ws.areas).map((a) => a.title)).toEqual([
      'Clients',
      'Business',
      'Home',
      'Health',
      'Friends & Family',
    ])
    expect(ws.tags.map((t) => t.title).sort()).toEqual(
      ['calls', 'computer', 'errands', 'waiting'].sort(),
    )
    expect(ws.headings.length).toBeGreaterThanOrEqual(7)
    expect(ws.checklist.length).toBeGreaterThanOrEqual(20)
    expect(ws.tasks.filter((t) => t.repeat !== null).length).toBeGreaterThanOrEqual(3)
    // Every template has exactly one open instance.
    for (const template of ws.tasks.filter((t) => t.repeat !== null)) {
      const open = ws.tasks.filter((t) => t.templateId === template.id && t.status === 'open')
      expect(open, template.title).toHaveLength(1)
    }
    // Some areas and projects are due for review, others are not (their own frequency).
    const items = [...ws.areas, ...ws.projects]
    const dueTitles = items.filter((i) => isDueForReview(i, today)).map((i) => i.title)
    expect(dueTitles).toContain('Clients')
    expect(dueTitles).not.toContain('Business')
    expect(dueTitles).not.toContain('Health')
    expect(dueTitles.length).toBeGreaterThan(0)
    expect(ws.areas.some((a) => a.reviewEvery !== null)).toBe(true)
    expect(ws.projects.some((p) => p.reviewEvery !== null)).toBe(true)
  })

  it('gives Morgan a smaller set and the new account nothing', async () => {
    const { db } = freshDb()
    const result = await resetToDemo(db, { timezone, now })
    const sync = new SyncService(db)
    const morgan = result.users.find((u) => u.email === 'morgan@example.com')
    const fresh = result.users.find((u) => u.email === 'new@example.com')
    const ws = listsOf(sync, morgan?.id as string)
    expect(views.openAreas(ws.areas).map((a) => a.title)).toEqual(['Home', 'Health', 'School'])
    expect(ws.tasks.some((t) => t.title.includes('plumber'))).toBe(true)
    expect(sync.hasEntities(fresh?.id as string)).toBe(false)
  })
})

describe('demo reset', () => {
  it('wipes existing accounts and makes Sam the only admin', async () => {
    const { db, sqliteVersion } = freshDb()
    const app = createApp({ db, version: 't', sqliteVersion, registrationOpen: true })
    const res = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'someone@example.com', password: 'password123' }),
    })
    expect(res.status).toBe(201)

    await resetToDemo(db, { timezone, now })
    const rows = db.select().from(users).all()
    expect(rows.map((u) => u.email).sort()).toEqual(DEMO_ACCOUNTS.map((a) => a.email).sort())
    expect(rows.filter((u) => u.isAdmin).map((u) => u.email)).toEqual(['sam@example.com'])
    expect(db.select().from(users).where(eq(users.email, 'someone@example.com')).get()).toBe(
      undefined,
    )

    // Running it again gives the same accounts, not doubles.
    await resetToDemo(db, { timezone, now })
    expect(db.select().from(users).all()).toHaveLength(DEMO_ACCOUNTS.length)
  })
})

describe('demo agents', () => {
  it('gives Sam two agents with recent activity and assigned tasks', async () => {
    const { db } = freshDb()
    await resetToDemo(db, { timezone, now })
    const sam = db.select().from(users).where(eq(users.email, 'sam@example.com')).get()
    const samId = sam?.id as string
    const list = new AgentService(db).list(samId)
    expect(list.map((a) => [a.name, a.icon])).toEqual([
      ['Research assistant', 'bot'],
      ['Bookkeeper', 'receipt'],
    ])
    const [research, books] = list
    const actors = db
      .select({ actor: changes.actor, ts: changes.ts, fields: changes.fields })
      .from(changes)
      .where(eq(changes.userId, samId))
      .all()
    for (const agent of [research, books]) {
      const own = actors.filter((c) => c.actor === `agent:${agent?.id}`)
      expect(own.length).toBeGreaterThanOrEqual(3)
      // Added, updated and completed something.
      expect(own.some((c) => 'title' in c.fields)).toBe(true)
      expect(own.some((c) => c.fields.status === 'completed')).toBe(true)
      expect(own.some((c) => 'notes' in c.fields && !('title' in c.fields))).toBe(true)
      // Spread over the last days, never in the future.
      for (const c of own) expect(Number(c.ts.split(':')[0])).toBeLessThanOrEqual(now.getTime())
    }
    expect(actors.some((c) => c.actor === `user:${samId}` && 'assigneeId' in c.fields)).toBe(true)

    const ws = listsOf(new SyncService(db), samId)
    const assignees = new Set(ws.tasks.map((t) => t.assigneeId).filter(Boolean))
    expect(assignees).toEqual(
      new Set([`user:${samId}`, `agent:${research?.id}`, `agent:${books?.id}`]),
    )
  })
})

describe('demo sign-in', () => {
  it('is not there without demo mode', async () => {
    const { db, sqliteVersion } = freshDb()
    await resetToDemo(db, { timezone, now })
    const app = createApp({ db, version: 't', sqliteVersion })
    expect((await app.request('/api/auth/demo')).status).toBe(404)
    expect((await app.request('/api/auth/demo/sam@example.com', { method: 'POST' })).status).toBe(
      404,
    )
    const status = await (await app.request('/api/auth/status')).json()
    expect(status.demo).toBeUndefined()
  })

  it('lists the accounts and signs in without a password in demo mode', async () => {
    const { db, sqliteVersion } = freshDb()
    await resetToDemo(db, { timezone, now })
    const app = createApp({ db, version: 't', sqliteVersion, demo: true })

    const status = await (await app.request('/api/auth/status')).json()
    expect(status.demo).toBe(true)
    expect(status.registration).toBe('closed')

    const list = await (await app.request('/api/auth/demo')).json()
    expect(list.accounts.map((a: { email: string }) => a.email)).toEqual(
      DEMO_ACCOUNTS.map((a) => a.email),
    )

    const res = await app.request('/api/auth/demo/sam@example.com', { method: 'POST' })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.user.email).toBe('sam@example.com')
    expect(body.user.isAdmin).toBe(true)
    const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] as string
    const me = await app.request('/api/auth/me', { headers: { cookie } })
    expect((await me.json()).user.email).toBe('sam@example.com')

    expect(
      (await app.request('/api/auth/demo/someone@example.com', { method: 'POST' })).status,
    ).toBe(404)
  })

  it('gives Sam calendars with an area and appointments relative to today', async () => {
    const { db, sqliteVersion } = freshDb()
    await resetToDemo(db, { timezone, now })
    const app = createApp({
      db,
      version: 't',
      sqliteVersion,
      demo: true,
      timezone,
      fetchFeed: demoFetchFeed(
        timezone,
        () => now,
        async () => {
          throw new Error('a demo feed went to the network')
        },
      ),
    })
    const res = await app.request('/api/auth/demo/sam@example.com', { method: 'POST' })
    const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] as string
    const to = addDays(today, 14)
    const events = await app.request(`/api/calendars/events?from=${today}&to=${to}`, {
      headers: { cookie },
    })
    const body = (await events.json()) as CalendarEventsResponse
    expect(body.failed).toEqual([])
    expect(body.calendars.map((c) => c.name)).toEqual(DEMO_CALENDARS.map((c) => c.name))

    // Every calendar belongs to one of Sam's areas.
    const areas = new Map(
      (buildDemoSet({ now, timezone, today })['sam@example.com'] ?? [])
        .filter((r) => r.entityType === 'area')
        .map((r) => [r.data.title, r.id]),
    )
    const pull = await app.request('/api/calendars', { headers: { cookie } })
    const list = (await pull.json()).calendars as { name: string; areaId: string | null }[]
    for (const c of DEMO_CALENDARS) {
      const areaId = list.find((x) => x.name === c.name)?.areaId
      expect(areaId).toBeTruthy()
      expect(areas.has(c.area)).toBe(true)
    }

    expect(body.events).toHaveLength(DEMO_CALENDARS.flatMap((c) => c.events).length)
    const todays = body.events.filter((e) => e.startDate === today)
    expect(todays.map((e) => [e.startTime, e.title])).toEqual([
      ['09:30', 'Stand-up with Fieldnote'],
      ['14:00', 'Design review: Crumb & Co.'],
      ['18:30', 'Dinner at Mum’s'],
    ])
    expect(body.events.find((e) => e.title === 'Morgan’s birthday')).toMatchObject({
      allDay: true,
      startDate: addDays(today, 3),
      endDate: addDays(today, 3),
    })
  })

  it('does not let a password open a demo account', async () => {
    const { db, sqliteVersion } = freshDb()
    await resetToDemo(db, { timezone, now })
    const app = createApp({ db, version: 't', sqliteVersion, demo: true })
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'sam@example.com', password: 'password123' }),
    })
    expect(res.status).toBe(401)
  })
})
