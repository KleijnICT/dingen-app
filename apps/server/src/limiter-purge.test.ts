import { afterEach, describe, expect, it, vi } from 'vitest'
import { earliest, PURGE_SLACK_MS, PurgeTimer } from './auth/purge.js'
import { PasswordResetService, RESET_PER_CLIENT } from './auth/reset.js'
import { AuthService } from './auth/service.js'
import { base32Encode } from './auth/totp.js'
import { CHALLENGE_TTL_MS, TwoStepService } from './auth/two-step.js'
import { parseMail } from './config.js'
import { type OpenedDatabase, openDatabase } from './db.js'
import { MailService } from './mail/service.js'
import { users } from './schema.js'

/**
 * What the limiters remember (client addresses, email addresses, accounts) is
 * forgotten by itself, also when the same key never comes back.
 */

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const SMTP = { SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'dingen@example.com' }

const open: OpenedDatabase[] = []
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const d of open.splice(0)) d.close()
})

function database() {
  const opened = openDatabase(':memory:')
  open.push(opened)
  return opened.db
}

function clock() {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
}

describe('PurgeTimer', () => {
  it('purges a minute after the first entry runs out, and again while anything is left', async () => {
    clock()
    const start = Date.now()
    const ends = [start + 10 * MINUTE, start + 30 * MINUTE]
    const purged: number[] = []
    const timer = new PurgeTimer(
      () => earliest(ends),
      (now) => {
        purged.push(now - start)
        for (let i = ends.length - 1; i >= 0; i--) if ((ends[i] as number) <= now) ends.splice(i, 1)
      },
    )
    timer.schedule()
    timer.schedule()
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(purged).toEqual([10 * MINUTE + PURGE_SLACK_MS, 30 * MINUTE + PURGE_SLACK_MS])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('sets no timer when nothing is held, and stops', () => {
    clock()
    const purge = vi.fn()
    new PurgeTimer(() => null, purge).schedule()
    expect(vi.getTimerCount()).toBe(0)
    const timer = new PurgeTimer(() => Date.now(), purge)
    timer.schedule()
    timer.stop()
    expect(vi.getTimerCount()).toBe(0)
    expect(purge).not.toHaveBeenCalled()
  })

  it('does not keep the process alive', () => {
    const timer = new PurgeTimer(
      () => Date.now() + HOUR,
      () => {},
    )
    const spy = vi.spyOn(globalThis, 'setTimeout')
    timer.schedule()
    const handle = spy.mock.results[0]?.value as NodeJS.Timeout
    expect(handle.hasRef()).toBe(false)
    timer.stop()
  })

  it('earliest is the smallest value, or null', () => {
    expect(earliest([])).toBeNull()
    expect(earliest([3, 1, 2])).toBe(1)
  })
})

describe('password reset: how long the limits remember an address', () => {
  const options = (clientKey: string) => ({
    clientKey,
    locale: 'en' as const,
    base: 'https://dingen.example.com',
  })

  function service() {
    const mail = new MailService(parseMail(SMTP), async () => {})
    return new PasswordResetService(database(), mail)
  }

  it('forgets a client address and an email address 61 minutes after the request', async () => {
    clock()
    const resets = service()
    expect(resets.request('Nobody@Example.com', options('203.0.113.1')).result).toBe('ok')
    // The client address and the email address, also when the address has no account.
    expect(resets.heldKeys()).toBe(2)
    await vi.advanceTimersByTimeAsync(HOUR + PURGE_SLACK_MS - 1000)
    expect(resets.heldKeys()).toBe(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(resets.heldKeys()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('forgets each key after its own last request, and a refusal does not extend that', async () => {
    clock()
    const resets = service()
    for (let i = 0; i < RESET_PER_CLIENT; i++) {
      resets.request(`p${i}@example.com`, options('203.0.113.1'))
    }
    await vi.advanceTimersByTimeAsync(30 * MINUTE)
    expect(resets.request('late@example.com', options('203.0.113.1')).result).toBe('limited')
    expect(resets.request('other@example.com', options('203.0.113.2')).result).toBe('ok')
    expect(resets.heldKeys()).toBe(RESET_PER_CLIENT + 1 + 2)
    // 11:01: the first client and its addresses are gone; the second client stays.
    await vi.advanceTimersByTimeAsync(31 * MINUTE)
    expect(resets.heldKeys()).toBe(2)
    await vi.advanceTimersByTimeAsync(30 * MINUTE)
    expect(resets.heldKeys()).toBe(0)
  })

  it('close forgets everything at once', () => {
    clock()
    const resets = service()
    resets.request('a@example.com', options('203.0.113.1'))
    resets.close()
    expect(resets.heldKeys()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('signing in: how long failed attempts are remembered', () => {
  it('forgets a failed attempt 16 minutes after the first one', async () => {
    clock()
    const auth = new AuthService(database(), { registration: 'open' })
    await expect(auth.login('nobody@example.com', 'wrong', '203.0.113.1')).rejects.toThrow(
      'invalid_credentials',
    )
    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    // A second failure in the same window does not extend it.
    await expect(auth.login('nobody@example.com', 'wrong', '203.0.113.1')).rejects.toThrow()
    await expect(auth.login('other@example.com', 'wrong', '203.0.113.1')).rejects.toThrow()
    expect(auth.heldAttemptKeys()).toBe(2)
    // 10:16:01, the first key is gone; the second was first seen at 10:10.
    await vi.advanceTimersByTimeAsync(6 * MINUTE + 1000)
    expect(auth.heldAttemptKeys()).toBe(1)
    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    expect(auth.heldAttemptKeys()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('still locks within the window', async () => {
    clock()
    const auth = new AuthService(database(), { registration: 'open' })
    for (let i = 0; i < 10; i++) {
      await expect(auth.login('nobody@example.com', 'wrong', '203.0.113.1')).rejects.toThrow(
        'invalid_credentials',
      )
    }
    await vi.advanceTimersByTimeAsync(14 * MINUTE)
    await expect(auth.login('nobody@example.com', 'wrong', '203.0.113.1')).rejects.toThrow(
      'too_many_attempts',
    )
    auth.close()
    expect(auth.heldAttemptKeys()).toBe(0)
  })
})

describe('two-step codes: how long sign-ins and wrong codes are remembered', () => {
  function service() {
    const db = database()
    db.insert(users)
      .values({
        id: 'u1',
        email: 'u@example.com',
        passwordHash: 'x',
        createdAt: new Date().toISOString(),
        totpSecret: base32Encode(Buffer.from('12345678901234567890')),
        totpEnabledAt: new Date().toISOString(),
      })
      .run()
    return new TwoStepService(db)
  }

  it('forgets a sign-in that never got its code after 6 minutes', async () => {
    clock()
    const twoStep = service()
    twoStep.createChallenge('u1')
    expect(twoStep.heldKeys()).toBe(1)
    await vi.advanceTimersByTimeAsync(CHALLENGE_TTL_MS + PURGE_SLACK_MS - 1000)
    expect(twoStep.heldKeys()).toBe(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(twoStep.heldKeys()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('forgets wrong codes 16 minutes after the first one', async () => {
    clock()
    const twoStep = service()
    expect(twoStep.verify('u1', '000000')).toBeNull()
    expect(twoStep.heldKeys()).toBe(1)
    await vi.advanceTimersByTimeAsync(15 * MINUTE)
    expect(twoStep.heldKeys()).toBe(1)
    await vi.advanceTimersByTimeAsync(PURGE_SLACK_MS + 1000)
    expect(twoStep.heldKeys()).toBe(0)
    twoStep.close()
  })
})
