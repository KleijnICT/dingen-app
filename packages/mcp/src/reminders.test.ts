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
  const server = createMcpServer(new DingenClient(transport, { today: () => TODAY }))
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  await mcp.connect(b)
})

// --- herinneringen ---
// `evening` and `time` are the fields from before dayparts (plan 25): converted.
describe('time and reminder', () => {
  it('a time becomes a reminder at that time, and the evening from 18:00', async () => {
    const task = await call('create_task', {
      title: 'Bel de huisarts',
      when: 'tomorrow',
      time: '08:00',
    })
    expect(task.time).toBeUndefined()
    expect(task.daypart).toBeUndefined()
    expect(task.reminder).toBe('2026-11-10 08:00')
    const late = await call('create_task', { title: 'Film', when: 'tomorrow', time: '20:15' })
    expect([late.daypart, late.reminder]).toEqual(['evening', '2026-11-10 20:15'])
  })

  it('takes a reminder on an earlier day, or none', async () => {
    const task = await call('create_task', {
      title: 'Container buiten zetten',
      when: '2026-11-12',
      time: '07:00',
      reminder: '2026-11-11 20:00',
    })
    expect(task.reminder).toBe('2026-11-11 20:00')
    const quiet = await call('create_task', {
      title: 'Lunch',
      when: 'today',
      time: '12:30',
      reminder: null,
    })
    expect(quiet.daypart).toBeUndefined()
    expect(quiet.reminder).toBeUndefined()
  })

  it('evening is the evening daypart, also with a time', async () => {
    const task = await call('create_task', {
      title: 'Afwassen',
      when: 'today',
      evening: true,
      time: '10:00',
    })
    expect(task.daypart).toBe('evening')
    const off = await call('update_task', { id: task.id, evening: false })
    expect(off.daypart).toBeUndefined()
  })

  it('refuses a time without a date and a reminder after the date', async () => {
    await expect(call('create_task', { title: 'x', time: '09:00' })).rejects.toThrow(/needs a date/)
    await expect(
      call('create_task', { title: 'x', when: 'today', reminder: '2026-11-10 09:00' }),
    ).rejects.toThrow(/after/)
    await expect(
      call('create_task', { title: 'x', when: 'today', time: '25:00' }),
    ).rejects.toThrow()
  })

  it('update_task leaves the reminder when the time moves, and clears both without a date', async () => {
    const task = await call('create_task', { title: 'Overleg', when: 'today', time: '10:00' })
    const moved = await call('update_task', { id: task.id, time: '19:00' })
    expect([moved.daypart, moved.reminder]).toEqual(['evening', '2026-11-09 10:00'])
    const later = await call('update_task', { id: task.id, when: '2026-11-13' })
    expect([later.daypart, later.reminder]).toEqual(['evening', '2026-11-13 10:00'])
    const off = await call('update_task', { id: task.id, reminder: null })
    expect(off.reminder).toBeUndefined()
    const again = await call('update_task', { id: task.id, time: '09:00', reminder: '09:00' })
    expect([again.daypart, again.reminder]).toEqual([undefined, '2026-11-13 09:00'])
    const cleared = await call('update_task', { id: task.id, when: 'someday' })
    expect([cleared.daypart, cleared.reminder]).toEqual([undefined, undefined])
  })

  it('a repeating task keeps the evening and the reminder for the next occurrence', async () => {
    const task = await call('create_task', {
      title: 'Medicijnen',
      when: 'today',
      time: '21:00',
      repeat: { unit: 'day' },
    })
    await call('complete_task', { id: task.id })
    const upcoming = await call('list_tasks', { list: 'upcoming' })
    const next = upcoming.find((t: { title: string }) => t.title === 'Medicijnen')
    expect(next).toMatchObject({
      when: '2026-11-10',
      daypart: 'evening',
      reminder: '2026-11-10 21:00',
    })
  })
})

describe('daypart and duration', () => {
  it('create_task takes the evening and a duration', async () => {
    const task = await call('create_task', {
      title: 'Offerte nalezen',
      when: 'tomorrow',
      daypart: 'evening',
      duration: 45,
    })
    expect(task).toMatchObject({ when: '2026-11-10', daypart: 'evening', duration: 45 })
    expect(task.reminder).toBeUndefined()
  })

  it('still accepts morning and afternoon from old callers, stored as none', async () => {
    const task = await call('create_task', {
      title: 'Offerte versturen',
      when: 'tomorrow',
      daypart: 'afternoon',
    })
    expect(task.daypart).toBeUndefined()
    const evening = await call('update_task', { id: task.id, daypart: 'evening' })
    expect(evening.daypart).toBe('evening')
    // On update a morning takes the evening off, like null.
    const morning = await call('update_task', { id: task.id, daypart: 'morning' })
    expect(morning.daypart).toBeUndefined()
    const today = await call('list_tasks', { list: 'upcoming' })
    expect(
      today.find((t: { title: string }) => t.title === 'Offerte versturen').daypart,
    ).toBeUndefined()
  })

  it('update_task changes and clears them', async () => {
    const task = await call('create_task', { title: 'Boodschappen', when: 'today' })
    const set = await call('update_task', { id: task.id, daypart: 'evening', duration: 30 })
    expect([set.daypart, set.duration]).toEqual(['evening', 30])
    const cleared = await call('update_task', { id: task.id, daypart: null, duration: null })
    expect([cleared.daypart, cleared.duration]).toEqual([undefined, undefined])
  })

  it('an explicit daypart wins over the deprecated evening and time', async () => {
    const task = await call('create_task', {
      title: 'Hardlopen',
      when: 'today',
      daypart: null,
      evening: true,
      time: '20:00',
    })
    expect([task.daypart, task.reminder]).toEqual([undefined, '2026-11-09 20:00'])
  })

  it('a daypart needs a date, a duration does not', async () => {
    await expect(call('create_task', { title: 'x', daypart: 'morning' })).rejects.toThrow(
      /needs a date/,
    )
    const inbox = await call('create_task', { title: 'Idee uitwerken', duration: 120 })
    expect([inbox.when, inbox.duration]).toEqual(['inbox', 120])
    await expect(call('create_task', { title: 'x', duration: 0 })).rejects.toThrow()
    await expect(call('create_task', { title: 'x', duration: 1441 })).rejects.toThrow()
    await expect(call('create_task', { title: 'x', duration: 2.5 })).rejects.toThrow()
  })

  it('moving to a list without a date clears the daypart but keeps the duration', async () => {
    const task = await call('create_task', {
      title: 'Fiets maken',
      when: 'today',
      daypart: 'evening',
      duration: 60,
    })
    const moved = await call('update_task', { id: task.id, when: 'anytime' })
    expect([moved.daypart, moved.duration]).toEqual([undefined, 60])
  })

  it('list_tasks filters on maxDuration and drops tasks without one', async () => {
    await call('create_task', { title: 'Kort klusje', when: 'today', duration: 5 })
    await call('create_task', { title: 'Lang klusje', when: 'today', duration: 90 })
    await call('create_task', { title: 'Geen schatting', when: 'today' })
    const titles = (rows: { title: string }[]) => rows.map((t) => t.title)
    const short = titles(await call('list_tasks', { list: 'today', maxDuration: 15 }))
    expect(short).toContain('Kort klusje')
    expect(short).not.toContain('Lang klusje')
    expect(short).not.toContain('Geen schatting')
    // The name from before 1.0 still works in 1.x.
    expect(titles(await call('list_tasks', { list: 'today', max_duration: 15 }))).toEqual(short)
    const all = titles(await call('list_tasks', { list: 'today' }))
    expect(all).toEqual(expect.arrayContaining(['Kort klusje', 'Lang klusje', 'Geen schatting']))
  })
})
