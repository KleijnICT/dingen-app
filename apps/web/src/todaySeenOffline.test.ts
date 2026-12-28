import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Dismissing "New in Today" offline (api.md §3.4): local at once, kept, sent later. */

const post = vi.fn()
const get = vi.fn()
vi.mock('./api.js', () => ({ api: { post, get } }))

const store = new Map<string, string>()
const user = (todaySeenOn: string | null) => ({
  id: 'U1',
  email: 'sam@example.com',
  createdAt: '2026-11-01T09:00:00.000Z',
  todaySeenOn,
})

async function load() {
  vi.resetModules()
  return import('./todaySeen.js')
}

beforeEach(() => {
  store.clear()
  post.mockReset()
  get.mockReset()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('New in Today, dismissed offline', () => {
  it('counts at once, lasts over a reload, and is sent when the server is back', async () => {
    post.mockRejectedValue(new Error('offline'))
    let seen = await load()
    seen.initTodaySeen(user('2026-11-18'))
    await seen.markTodaySeen('2026-11-19')
    expect(JSON.parse(store.get('dingen.todaySeen.U1') ?? 'null')).toEqual({
      day: '2026-11-19',
      pending: true,
    })
    expect(post).toHaveBeenCalledWith('/api/auth/today-seen', { date: '2026-11-19' })

    // Reload while still offline: the account still says the 18th, this device the 19th.
    seen = await load()
    post.mockClear()
    seen.initTodaySeen(user('2026-11-18'))
    await new Promise((r) => setTimeout(r, 0))
    expect(post).toHaveBeenCalledTimes(1)

    // The connection is back.
    post.mockResolvedValue({ ok: true, todaySeenOn: '2026-11-19' })
    get.mockResolvedValue({ user: user('2026-11-18') })
    await seen.refreshTodaySeen()
    expect(post).toHaveBeenLastCalledWith('/api/auth/today-seen', { date: '2026-11-19' })
    expect(JSON.parse(store.get('dingen.todaySeen.U1') ?? 'null')).toBeNull()

    post.mockClear()
    await seen.refreshTodaySeen()
    expect(post).not.toHaveBeenCalled()
  })

  it('does not send when the account already has that day or a later one', async () => {
    post.mockRejectedValue(new Error('offline'))
    let seen = await load()
    seen.initTodaySeen(user(null))
    await seen.markTodaySeen('2026-11-19')

    seen = await load()
    post.mockClear()
    seen.initTodaySeen(user('2026-11-20'))
    await new Promise((r) => setTimeout(r, 0))
    expect(post).not.toHaveBeenCalled()
    expect(store.has('dingen.todaySeen.U1')).toBe(false)
  })

  it('keeps the later day', async () => {
    const { laterDay } = await load()
    expect(laterDay(null, '2026-11-19')).toBe('2026-11-19')
    expect(laterDay('2026-11-20', '2026-11-19')).toBe('2026-11-20')
    expect(laterDay('2026-11-18', null)).toBe('2026-11-18')
  })
})
