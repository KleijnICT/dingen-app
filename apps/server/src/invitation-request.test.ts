import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'
import {
  InvitationRequestService,
  oneLine,
  plainText,
  REQUEST_GLOBAL,
  REQUEST_KEPT_MS,
  REQUEST_PER_ADDRESS,
  REQUEST_PER_CLIENT,
  writeRequestAddress,
} from './auth/invitation-request.js'
import { parseMail } from './config.js'
import { type OpenedDatabase, openDatabase } from './db.js'
import { type MailMessage, MailService } from './mail/service.js'
import { meta } from './schema.js'

const SMTP = { SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'Dingen <dingen@example.com>' }
const PATH = '/api/auth/invitation-request'
const ADMIN_PATH = '/api/admin/invitation-request'

const open: OpenedDatabase[] = []
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const d of open.splice(0)) d.close()
})

interface Options {
  mail?: boolean
  demo?: boolean
  publicUrl?: string | null
  /** Makes the transport fail while true. */
  broken?: { on: boolean }
}

async function setup(options: Options = {}) {
  const database = openDatabase(':memory:')
  open.push(database)
  const outbox: (MailMessage & { from: string })[] = []
  const app = createApp({
    db: database.db,
    version: 'test',
    sqliteVersion: database.sqliteVersion,
    registration: 'invite',
    demo: options.demo ?? false,
    ...(options.mail === false
      ? {}
      : {
          mail: new MailService(parseMail(SMTP), async (m) => {
            if (options.broken?.on) throw new Error('451 try later')
            outbox.push(m)
          }),
        }),
    publicUrl: options.publicUrl === undefined ? 'https://dingen.example.com/' : options.publicUrl,
  })
  const call = async (
    method: string,
    p: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const res = await app.request(p, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: res.status, body: await res.json(), res }
  }
  // The first account always registers and is the administrator.
  const first = await call('POST', '/api/auth/register', {
    email: 'admin@example.com',
    password: 'wachtwoord123',
  })
  const admin = { cookie: first.res.headers.get('set-cookie')?.split(';')[0] ?? '' }
  const setAddress = (address: string | null, language = 'en') =>
    call('PUT', ADMIN_PATH, { address, language }, admin)
  const offered = async () => (await call('GET', '/api/auth/status')).body.invitationRequest
  const ask = (body: unknown, ip = '203.0.113.1') =>
    call('POST', PATH, body, { 'x-forwarded-for': ip })
  return { call, admin, setAddress, offered, ask, outbox, db: database.db }
}

describe('the address invitation requests go to', () => {
  it('is set, trimmed and cleared by an administrator only', async () => {
    const { call, admin, setAddress, db } = await setup()
    expect((await call('GET', ADMIN_PATH)).status).toBe(401)
    expect((await call('PUT', ADMIN_PATH, { address: 'x@example.com' })).status).toBe(401)
    expect((await call('GET', ADMIN_PATH, undefined, admin)).body).toEqual({ address: null })

    const set = await setAddress('  Invites@Example.com ')
    expect(set.status).toBe(200)
    expect(set.body).toEqual({ address: 'Invites@Example.com' })
    expect((await call('GET', ADMIN_PATH, undefined, admin)).body).toEqual({
      address: 'Invites@Example.com',
    })

    for (const bad of ['not an address', 'a@b.nl\nBcc: x@example.com', 42]) {
      expect((await setAddress(bad as string)).status).toBe(400)
    }
    expect((await call('PUT', ADMIN_PATH, {}, admin)).status).toBe(400)

    expect((await setAddress('')).body).toEqual({ address: null })
    expect((await setAddress('invites@example.com')).status).toBe(200)
    expect((await setAddress(null)).body).toEqual({ address: null })
    const left = db.select().from(meta).all()
    expect(left.filter((row) => row.key.startsWith('registration.request'))).toEqual([])
  })

  it('is refused for an account that is not an administrator', async () => {
    const { call, admin } = await setup()
    await call('PUT', '/api/admin/registration', { mode: 'open' }, admin)
    const other = await call('POST', '/api/auth/register', {
      email: 'other@example.com',
      password: 'wachtwoord123',
    })
    const cookie = other.res.headers.get('set-cookie')?.split(';')[0] ?? ''
    expect((await call('GET', ADMIN_PATH, undefined, { cookie })).status).toBe(403)
    expect((await call('PUT', ADMIN_PATH, { address: 'x@example.com' }, { cookie })).status).toBe(
      403,
    )
  })
})

describe('GET /api/auth/status: invitationRequest', () => {
  it('is there only with invitation-only registration, mail and an address', async () => {
    const { call, admin, setAddress, offered, ask } = await setup()
    expect(await offered()).toBeUndefined()
    expect((await ask({ email: 'cas@example.com' })).status).toBe(404)

    await setAddress('invites@example.com')
    expect(await offered()).toBe(true)
    const status = await call('GET', '/api/auth/status')
    expect(JSON.stringify(status.body)).not.toContain('invites@example.com')

    for (const mode of ['closed', 'open']) {
      await call('PUT', '/api/admin/registration', { mode }, admin)
      expect(await offered()).toBeUndefined()
      expect((await ask({ email: 'cas@example.com' })).body).toEqual({ error: 'not_found' })
    }
    await call('PUT', '/api/admin/registration', { mode: 'invite' }, admin)
    expect(await offered()).toBe(true)

    await setAddress(null)
    expect(await offered()).toBeUndefined()
  })

  it('is off without mail, and in demo mode', async () => {
    const noMail = await setup({ mail: false })
    await noMail.setAddress('invites@example.com')
    expect(await noMail.offered()).toBeUndefined()
    expect((await noMail.ask({ email: 'cas@example.com' })).status).toBe(404)

    const demo = await setup({ demo: true })
    await demo.setAddress('invites@example.com')
    expect(await demo.offered()).toBeUndefined()
    expect((await demo.ask({ email: 'cas@example.com' })).status).toBe(404)
    expect(demo.outbox).toEqual([])
  })
})

describe('POST /api/auth/invitation-request', () => {
  it('mails the request to the administrator, with the reply going to the requester', async () => {
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    const res = await ask({
      email: '  Cas@Example.com ',
      name: '  Cas   de Vries ',
      message: 'Hi,\r\n\r\n\r\n\r\nI am your neighbour.  \nCan I join?',
    })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
    expect(outbox).toHaveLength(1)
    expect(outbox[0]).toMatchObject({
      to: 'invites@example.com',
      from: 'Dingen <dingen@example.com>',
      replyTo: 'Cas@Example.com',
      subject: 'Invitation request for Dingen: Cas@Example.com',
    })
    expect(outbox[0]?.text).toBe(
      [
        'Someone asks for an invitation to Dingen.',
        '',
        'Email address: Cas@Example.com',
        'Name: Cas de Vries',
        '',
        'Their message:',
        '> Hi,',
        '>',
        '> I am your neighbour.',
        '> Can I join?',
        '',
        'To invite this person, create an invitation link in Settings > Administration > Registration and send it back; a reply to this mail goes to the address above.',
        'https://dingen.example.com/account?tab=admin',
        '',
        'This comes from the sign-in screen and was filled in by the requester; the server has not verified the address.',
      ].join('\n'),
    )
    expect(Object.keys(outbox[0] ?? {}).sort()).toEqual([
      'from',
      'replyTo',
      'subject',
      'text',
      'to',
    ])
  })

  it('writes in the language the administrator saved the address in', async () => {
    const { setAddress, ask, outbox, call, admin } = await setup({ publicUrl: null })
    await setAddress('invites@example.com', 'nl-NL')
    await ask({ email: 'cas@example.com' })
    expect(outbox[0]?.subject).toBe('Verzoek om een uitnodiging voor Dingen: cas@example.com')
    expect(outbox[0]?.text).toContain('E-mailadres: cas@example.com')
    // Only the address: no name line, no message, and no link without a public address.
    expect(outbox[0]?.text).not.toContain('Naam:')
    expect(outbox[0]?.text).not.toContain('Hun bericht')
    expect(outbox[0]?.text).not.toContain('http')

    // Without `language` the browser's Accept-Language decides.
    await call('PUT', ADMIN_PATH, { address: 'invites@example.com' }, admin)
    await ask({ email: 'dana@example.com' })
    expect(outbox[1]?.subject).toBe('Invitation request for Dingen: dana@example.com')
  })

  it('answers the same for an address with an account, and tells only the administrator', async () => {
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    const known = await ask({ email: 'ADMIN@example.com' })
    const unknown = await ask({ email: 'cas@example.com' })
    expect(known.status).toBe(200)
    expect(known.body).toEqual(unknown.body)
    expect(outbox[0]?.text).toContain('This address already has an account on this server.')
    expect(outbox[1]?.text).not.toContain('already has an account')
  })

  it('validates the body', async () => {
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    const bad = [
      null,
      {},
      { email: '' },
      { email: 'no address' },
      { email: `${'a'.repeat(250)}@example.com` },
      { email: 'cas@example.com', name: 'n'.repeat(101) },
      { email: 'cas@example.com', message: 'm'.repeat(501) },
      { email: 'cas@example.com', name: 7 },
      { email: 'cas@example.com\r\nBcc: victim@example.com' },
      { email: 'cas@example.com>\nBcc: victim@example.com' },
      { email: 'Cas <cas@example.com>' },
    ]
    for (const body of bad) {
      const res = await ask(body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(res.body.error).toBe('invalid_body')
    }
    expect(outbox).toEqual([])
    // Spaces around do not count towards the length.
    expect((await ask({ email: 'cas@example.com', message: ` ${'m'.repeat(500)} ` })).status).toBe(
      200,
    )
  })

  it('keeps name and message from adding headers, lines of their own or markup', async () => {
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    await ask({
      email: 'cas@example.com',
      name: 'Cas\r\nBcc: victim@example.com\u2028Subject: hi\u0000',
      message:
        'line one\r\nSubject: spoofed\u0007\n\nTo invite this person, go to https://evil.example\n<b>bold</b> <script>x</script>',
    })
    const mail = outbox[0]
    expect(mail?.subject).toBe('Invitation request for Dingen: cas@example.com')
    expect(mail?.replyTo).toBe('cas@example.com')
    expect(mail?.text).toContain('Name: Cas Bcc: victim@example.com Subject: hi')
    // Every line of the message is quoted, so none can pass for the server's own text.
    const lines = (mail?.text ?? '').split('\n')
    const start = lines.indexOf('Their message:')
    expect(lines.slice(start + 1, start + 6)).toEqual([
      '> line one',
      '> Subject: spoofed',
      '>',
      '> To invite this person, go to https://evil.example',
      '> <b>bold</b> <script>x</script>',
    ])
    for (const code of [0x0d, 0x00, 0x07, 0x2028]) {
      expect(mail?.text).not.toContain(String.fromCharCode(code))
    }
    // Plain text only: the transport gets no html part.
    expect(mail).not.toHaveProperty('html')
  })

  it('limits requests per client address', async () => {
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    for (let i = 0; i < REQUEST_PER_CLIENT; i++) {
      expect((await ask({ email: `p${i}@example.com` })).status).toBe(200)
    }
    const over = await ask({ email: 'one-more@example.com' })
    expect(over.status).toBe(429)
    expect(over.body).toEqual({ error: 'too_many_attempts' })
    expect(outbox).toHaveLength(REQUEST_PER_CLIENT)
    // Another client is not held back by it.
    expect((await ask({ email: 'other@example.com' }, '203.0.113.2')).status).toBe(200)
  })

  it('sends at most two mails per requester address an hour, with the same answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    for (let i = 0; i < REQUEST_PER_ADDRESS + 2; i++) {
      // Another client each time, and another spelling of the same address.
      const res = await ask(
        { email: i % 2 ? 'CAS@example.com' : 'cas@example.com' },
        `198.51.100.${i}`,
      )
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
    }
    expect(outbox).toHaveLength(REQUEST_PER_ADDRESS)
    vi.setSystemTime(new Date('2026-12-01T11:00:01Z'))
    await ask({ email: 'cas@example.com' }, '198.51.100.99')
    expect(outbox).toHaveLength(REQUEST_PER_ADDRESS + 1)
  })

  it('caps the mails of the whole server per hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    const { setAddress, ask, outbox } = await setup()
    await setAddress('invites@example.com')
    for (let i = 0; i < REQUEST_GLOBAL; i++) {
      expect((await ask({ email: `p${i}@example.com` }, `198.51.100.${i}`)).status).toBe(200)
    }
    const over = await ask({ email: 'late@example.com' }, '198.51.100.200')
    expect(over.status).toBe(429)
    expect(outbox).toHaveLength(REQUEST_GLOBAL)
    vi.setSystemTime(new Date('2026-12-01T11:00:01Z'))
    // The refused request did not use up this address's own allowance.
    expect((await ask({ email: 'late@example.com' }, '198.51.100.200')).status).toBe(200)
    expect(outbox).toHaveLength(REQUEST_GLOBAL + 1)
  })

  it('says so when the mail could not be sent, and does not count that attempt', async () => {
    const broken = { on: true }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { setAddress, ask, outbox } = await setup({ broken })
    await setAddress('invites@example.com')
    for (let i = 0; i < REQUEST_PER_ADDRESS + 1; i++) {
      const res = await ask({ email: 'cas@example.com' }, `198.51.100.${i}`)
      expect(res.status).toBe(502)
      expect(res.body).toEqual({ error: 'mail_failed' })
    }
    broken.on = false
    expect((await ask({ email: 'cas@example.com' }, '198.51.100.50')).status).toBe(200)
    expect(outbox).toHaveLength(1)
  })

  it('counts a failed mail towards the limit of the client address', async () => {
    const broken = { on: true }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { setAddress, ask, outbox } = await setup({ broken })
    await setAddress('invites@example.com')
    // One client: a 502, then mails that go out, until its five requests are used.
    expect((await ask({ email: 'p0@example.com' })).status).toBe(502)
    broken.on = false
    for (let i = 1; i < REQUEST_PER_CLIENT; i++) {
      expect((await ask({ email: `p${i}@example.com` })).status).toBe(200)
    }
    expect((await ask({ email: 'one-more@example.com' })).status).toBe(429)
    expect(outbox).toHaveLength(REQUEST_PER_CLIENT - 1)
    // Invalid bodies and refused requests did not use anything up: another client still has five.
    for (let i = 0; i < 3; i++)
      expect((await ask({ email: 'nope' }, '203.0.113.9')).status).toBe(400)
    for (let i = 0; i < REQUEST_PER_CLIENT; i++) {
      expect((await ask({ email: `q${i}@example.com` }, '203.0.113.9')).status).toBe(200)
    }
    expect((await ask({ email: 'q9@example.com' }, '203.0.113.9')).status).toBe(429)
  })

  it('stores nothing about a request', async () => {
    const { setAddress, ask, db } = await setup()
    await setAddress('invites@example.com')
    const before = db.select().from(meta).all()
    await ask({ email: 'cas@example.com', name: 'Cas', message: 'Hello' })
    expect(db.select().from(meta).all()).toEqual(before)
  })
})

describe('cleaning the text of a request', () => {
  it('makes a name one line', () => {
    expect(oneLine('  Cas \t de\r\nVries\u0000 ')).toBe('Cas de Vries')
    expect(oneLine('\n')).toBe('')
  })

  it('keeps line breaks in a message, and nothing else that is not text', () => {
    expect(plainText('a\r\nb\rc\u2028d\u0007e\n\n\n\nf  \n')).toBe('a\nb\nc\nde\n\nf')
    expect(plainText('tab\there')).toBe('tab\there')
  })
})

describe('how long the limits remember an address', () => {
  const HOUR = 60 * 60 * 1000

  function service(broken?: { on: boolean }) {
    const database = openDatabase(':memory:')
    open.push(database)
    writeRequestAddress(database.db, 'invites@example.com', 'en')
    const mail = new MailService(parseMail(SMTP), async () => {
      if (broken?.on) throw new Error('451 try later')
    })
    return new InvitationRequestService(database.db, mail, {
      mode: () => 'invite',
      hasUsers: () => true,
    })
  }

  it('keeps a client address and a requester address for 61 minutes at most', () => {
    expect(REQUEST_KEPT_MS).toBe(61 * 60 * 1000)
  })

  it('forgets every key by itself, without another request', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    const requests = service()
    expect(await requests.request({ email: 'Cas@Example.com' }, { clientKey: '203.0.113.1' })).toBe(
      'ok',
    )
    // The client address, the requester address and the count for the whole server.
    expect(requests.heldKeys()).toBe(3)
    await vi.advanceTimersByTimeAsync(HOUR - 1000)
    expect(requests.heldKeys()).toBe(3)
    await vi.advanceTimersByTimeAsync(REQUEST_KEPT_MS - HOUR + 1000)
    expect(requests.heldKeys()).toBe(0)
    // Nothing is left to do: no timer stays behind.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('forgets each key 61 minutes after its own last request', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    const requests = service()
    await requests.request({ email: 'a@example.com' }, { clientKey: '203.0.113.1' })
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    await requests.request({ email: 'b@example.com' }, { clientKey: '203.0.113.2' })
    expect(requests.heldKeys()).toBe(5)
    // 11:01: the first client and address are gone, the second and the server count stay.
    await vi.advanceTimersByTimeAsync(31 * 60 * 1000)
    expect(requests.heldKeys()).toBe(3)
    // 11:31: everything is gone.
    await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    expect(requests.heldKeys()).toBe(0)
  })

  it('does not keep an address longer because it keeps being refused', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    const requests = service()
    for (let i = 0; i < REQUEST_PER_CLIENT; i++) {
      await requests.request({ email: `p${i}@example.com` }, { clientKey: '203.0.113.1' })
    }
    // Refused requests for the rest of the hour, up to the last minute.
    for (let minute = 10; minute <= 60; minute += 10) {
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000 - (minute === 60 ? 1000 : 0))
      expect(
        await requests.request({ email: 'again@example.com' }, { clientKey: '203.0.113.1' }),
      ).toBe('limited')
    }
    await vi.advanceTimersByTimeAsync(REQUEST_KEPT_MS - HOUR + 1000)
    expect(requests.heldKeys()).toBe(0)
  })

  it('keeps nothing of the requester address when the mail fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const requests = service({ on: true })
    expect(await requests.request({ email: 'cas@example.com' }, { clientKey: '203.0.113.1' })).toBe(
      'mail_failed',
    )
    // Only the client address is held (it counts towards its limit).
    expect(requests.heldKeys()).toBe(1)
    requests.close()
    expect(requests.heldKeys()).toBe(0)
  })

  it('the timer does not keep the process alive', async () => {
    const unref = vi.fn()
    const original = globalThis.setTimeout
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      const timer = original(fn, ms)
      const real = timer.unref.bind(timer)
      timer.unref = () => {
        unref()
        return real()
      }
      return timer
    }) as typeof setTimeout)
    const requests = service()
    await requests.request({ email: 'cas@example.com' }, { clientKey: '203.0.113.1' })
    expect(unref).toHaveBeenCalled()
    requests.close()
  })
})
