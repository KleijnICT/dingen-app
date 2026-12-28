import { newTask, ulid } from '@dingen/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { writeRegistration } from './admin/registration.js'
import { createApp } from './app.js'
import { openDatabase } from './db.js'

const database = openDatabase(':memory:')
const app = createApp({ db: database.db, version: 'test', sqliteVersion: database.sqliteVersion })

afterAll(() => database.close())

const json = (body: unknown, extra: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...extra },
  body: JSON.stringify(body),
})

async function register(email: string, password = 'wachtwoord123') {
  const res = await app.request('/api/auth/register', json({ email, password }))
  return { res, cookie: res.headers.get('set-cookie') ?? '', body: await res.json() }
}

function taskChange(title: string) {
  const { id, ...fields } = newTask({ title })
  return {
    id: ulid(),
    entityType: 'task',
    entityId: id,
    fields,
    ts: `${'0'.repeat(14)}1:00000:T`,
    clientId: 'T',
  }
}

describe('registratie en login', () => {
  it('weigert sync zonder sessie of token', async () => {
    const res = await app.request('/api/sync/snapshot')
    expect(res.status).toBe(401)
  })

  it('laat de eerste gebruiker registreren en sluit daarna de registratie', async () => {
    const before = await (await app.request('/api/auth/status')).json()
    expect(before).toEqual({ hasUsers: false, registrationOpen: true, registration: 'closed' })

    const first = await register('Martien@Example.com')
    expect(first.res.status).toBe(201)
    expect(first.body.user.email).toBe('martien@example.com')
    expect(first.cookie).toMatch(/dingen_session=.+HttpOnly/)
    expect(first.cookie).toMatch(/SameSite=Lax/)

    const after = await (await app.request('/api/auth/status')).json()
    expect(after).toEqual({ hasUsers: true, registrationOpen: false, registration: 'closed' })

    const second = await register('ander@example.com')
    expect(second.res.status).toBe(401)
    expect(second.body.error).toBe('registration_closed')
  })

  it('weigert een zwak wachtwoord en een dubbel e-mailadres', async () => {
    const openApp = createApp({
      db: database.db,
      version: 'test',
      sqliteVersion: database.sqliteVersion,
      registrationOpen: true,
    })
    const weak = await openApp.request(
      '/api/auth/register',
      json({ email: 'x@example.com', password: 'kort' }),
    )
    expect(weak.status).toBe(400)
    const dup = await openApp.request(
      '/api/auth/register',
      json({ email: 'martien@example.com', password: 'wachtwoord123' }),
    )
    expect(dup.status).toBe(409)
  })

  it('logt in met cookie, kent /me, en logt uit', async () => {
    const login = await app.request(
      '/api/auth/login',
      json({ email: 'martien@example.com', password: 'wachtwoord123' }),
    )
    expect(login.status).toBe(200)
    const cookie = login.headers.get('set-cookie') ?? ''
    const me = await app.request('/api/auth/me', { headers: { cookie } })
    expect(me.status).toBe(200)
    expect((await me.json()).user.email).toBe('martien@example.com')

    const logout = await app.request('/api/auth/logout', { method: 'POST', headers: { cookie } })
    expect(logout.status).toBe(200)
    const meAfter = await app.request('/api/auth/me', { headers: { cookie } })
    expect(meAfter.status).toBe(401)
  })

  it('weigert een fout wachtwoord en blokkeert na te veel pogingen', async () => {
    const attempt = () =>
      app.request('/api/auth/login', json({ email: 'martien@example.com', password: 'fout-fout' }))
    for (let i = 0; i < 10; i++) {
      expect((await attempt()).status).toBe(401)
    }
    expect((await attempt()).status).toBe(429)
    // Ook het goede wachtwoord is nu tijdelijk geblokkeerd voor deze combinatie.
    const good = await app.request(
      '/api/auth/login',
      json({ email: 'martien@example.com', password: 'wachtwoord123' }),
    )
    expect(good.status).toBe(429)
  })
})

describe('API-tokens en scheiding', () => {
  it('maakt een token via een sessie, gebruikt hem als Bearer, en kan hem intrekken', async () => {
    // Ander IP dan de geblokkeerde test hierboven: de limiet geldt per e-mail én IP.
    const login = await app.request(
      '/api/auth/login',
      json(
        { email: 'martien@example.com', password: 'wachtwoord123' },
        { 'x-forwarded-for': '10.0.0.2' },
      ),
    )
    expect(login.status).toBe(200)
    const cookie = login.headers.get('set-cookie') ?? ''
    const created = await app.request(
      '/api/agents',
      json(
        { name: 'Claude', icon: 'bot', color: 'gray', grants: [{ scope: 'all', level: 'manage' }] },
        { cookie },
      ),
    )
    expect(created.status).toBe(201)
    const { token, agent } = await created.json()
    expect(token).toMatch(/^dgn_/)
    expect(agent.tokenPrefix).toBe(token.slice(0, 10))

    const me = await app.request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } })
    expect(me.status).toBe(200)
    const meBody = await me.json()
    expect(meBody.source).toBe('token')
    expect(meBody.member).toBe(`agent:${agent.id}`)

    const list = await app.request('/api/agents', { headers: { cookie } })
    expect((await list.json()).agents).toHaveLength(1)

    // Een token mag geen agents maken of zien.
    const viaToken = await app.request(
      '/api/agents',
      json(
        { name: 'nee', icon: 'bot', color: 'gray', grants: [] },
        { authorization: `Bearer ${token}` },
      ),
    )
    expect(viaToken.status).toBe(403)
    const old = await app.request('/api/auth/tokens', { headers: { cookie } })
    expect(old.status).toBe(404)

    const del = await app.request(`/api/agents/${agent.id}`, {
      method: 'DELETE',
      headers: { cookie },
    })
    expect(del.status).toBe(200)
    const meAfter = await app.request('/api/auth/me', {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(meAfter.status).toBe(401)
  })

  it('houdt de data van twee gebruikers gescheiden over de HTTP-laag', async () => {
    // The stored mode wins over the starting value (plan 32); this database already has one.
    writeRegistration(database.db, 'open')
    const openApp = createApp({
      db: database.db,
      version: 'test',
      sqliteVersion: database.sqliteVersion,
      registrationOpen: true,
    })
    const alice = await openApp.request(
      '/api/auth/register',
      json({ email: 'alice@example.com', password: 'wachtwoord123' }),
    )
    const bob = await openApp.request(
      '/api/auth/register',
      json({ email: 'bob@example.com', password: 'wachtwoord123' }),
    )
    const aliceCookie = alice.headers.get('set-cookie') ?? ''
    const bobCookie = bob.headers.get('set-cookie') ?? ''

    const push = await openApp.request(
      '/api/sync/push',
      json({ changes: [taskChange('Van Alice')] }, { cookie: aliceCookie }),
    )
    expect(push.status).toBe(200)

    const aliceSnap = await (
      await openApp.request('/api/sync/snapshot', { headers: { cookie: aliceCookie } })
    ).json()
    const bobSnap = await (
      await openApp.request('/api/sync/snapshot', { headers: { cookie: bobCookie } })
    ).json()
    expect(aliceSnap.entities).toHaveLength(1)
    expect(bobSnap.entities).toHaveLength(0)
    const bobPull = await (
      await openApp.request(`/api/sync/pull?cursor=${encodeURIComponent('{}')}`, {
        headers: { cookie: bobCookie },
      })
    ).json()
    expect(bobPull.spaces.flatMap((s: { entities: unknown[] }) => s.entities)).toHaveLength(0)
  })
})

describe("Today's new tasks seen", () => {
  it('remembers the day on the account and rejects a bad date', async () => {
    const own = openDatabase(':memory:')
    const app = createApp({ db: own.db, version: 'test', sqliteVersion: own.sqliteVersion })
    const reg = await app.request(
      '/api/auth/register',
      json({ email: 'vandaag@example.com', password: 'wachtwoord123' }),
    )
    const cookie = reg.headers.get('set-cookie') ?? ''
    const before = await (await app.request('/api/auth/me', { headers: { cookie } })).json()
    expect(before.user.todaySeenOn).toBeNull()

    const ok = await app.request('/api/auth/today-seen', json({ date: '2026-11-19' }, { cookie }))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ok: true, todaySeenOn: '2026-11-19' })
    const after = await (await app.request('/api/auth/me', { headers: { cookie } })).json()
    expect(after.user.todaySeenOn).toBe('2026-11-19')

    // A late retry with an older day (a device that was offline) changes nothing.
    const late = await app.request('/api/auth/today-seen', json({ date: '2026-11-17' }, { cookie }))
    expect(late.status).toBe(200)
    expect(await late.json()).toEqual({ ok: true, todaySeenOn: '2026-11-19' })
    const same = await app.request('/api/auth/today-seen', json({ date: '2026-11-19' }, { cookie }))
    expect(await same.json()).toEqual({ ok: true, todaySeenOn: '2026-11-19' })
    const next = await app.request('/api/auth/today-seen', json({ date: '2026-11-20' }, { cookie }))
    expect(await next.json()).toEqual({ ok: true, todaySeenOn: '2026-11-20' })
    const me = await (await app.request('/api/auth/me', { headers: { cookie } })).json()
    expect(me.user.todaySeenOn).toBe('2026-11-20')

    const bad = await app.request('/api/auth/today-seen', json({ date: 'morgen' }, { cookie }))
    expect(bad.status).toBe(400)
    const anonymous = await app.request('/api/auth/today-seen', json({ date: '2026-11-19' }))
    expect(anonymous.status).toBe(401)
    own.close()
  })
})

describe('changing the password', () => {
  // Its own server: the login lock of the tests above must not reach these accounts.
  const own = openDatabase(':memory:')
  afterAll(() => own.close())
  const app = createApp({
    db: own.db,
    version: 'test',
    sqliteVersion: own.sqliteVersion,
    registrationOpen: true,
  })
  const database = own
  const email = 'pw@example.com'
  beforeAll(async () => {
    const res = await app.request('/api/auth/register', json({ email, password: 'wachtwoord123' }))
    expect(res.status).toBe(201)
  })
  async function signIn(email: string, password: string) {
    const res = await app.request('/api/auth/login', json({ email, password }))
    expect(res.status).toBe(200)
    return res.headers.get('set-cookie') ?? ''
  }
  const me = async (cookie: string) =>
    (await app.request('/api/auth/me', { headers: { cookie } })).status
  const change = (cookie: string, body: Record<string, unknown>) =>
    app.request('/api/auth/password', json(body, { cookie }))

  it('keeps every session without signOutOthers', async () => {
    const here = await signIn(email, 'wachtwoord123')
    const there = await signIn(email, 'wachtwoord123')
    const res = await change(here, {
      currentPassword: 'wachtwoord123',
      password: 'nieuwwachtwoord1',
    })
    expect(await res.json()).toEqual({ ok: true, signedOut: 0 })
    expect(await me(here)).toBe(200)
    expect(await me(there)).toBe(200)
  })

  it('ends the other sessions, not this one, nor agent tokens', async () => {
    const here = await signIn(email, 'nieuwwachtwoord1')
    const there = await signIn(email, 'nieuwwachtwoord1')
    const third = await signIn(email, 'nieuwwachtwoord1')
    const agent = await app.request(
      '/api/agents',
      json(
        { name: 'pw', icon: 'bot', color: 'gray', grants: [{ scope: 'all', level: 'read' }] },
        { cookie: here },
      ),
    )
    const { token } = await agent.json()
    // Someone else's session stays as well.
    database.sqlite.exec(
      "insert into users (id, email, password_hash, created_at) values ('pw-other', 'pw-other@example.com', 'x', '2026-01-01');" +
        "insert into sessions (id, user_id, created_at, expires_at, last_seen_at) values ('pw-other-session', 'pw-other', '2026-01-01', '2999-01-01', '2026-01-01')",
    )

    const res = await change(here, {
      currentPassword: 'nieuwwachtwoord1',
      password: 'wachtwoord123',
      signOutOthers: true,
    })
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.signedOut).toBeGreaterThanOrEqual(2)
    expect(await me(here)).toBe(200)
    expect(await me(there)).toBe(401)
    expect(await me(third)).toBe(401)
    const sync = await app.request('/api/sync/snapshot', {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(sync.status).not.toBe(401)
    const kept = database.sqlite
      .prepare("select 1 from sessions where id = 'pw-other-session'")
      .get()
    expect(kept).toBeTruthy()
  })

  it('changes nothing when the current password is wrong', async () => {
    const here = await signIn(email, 'wachtwoord123')
    const there = await signIn(email, 'wachtwoord123')
    const res = await change(here, {
      currentPassword: 'fout-wachtwoord',
      password: 'nog-een-wachtwoord',
      signOutOthers: true,
    })
    expect(res.status).toBe(401)
    expect(await me(there)).toBe(200)
  })
})
