import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { newChecklistItem, newProject, newTask, type Snapshot, type Writer } from '@dingen/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { completionSoundOn, setCompletionSound } from './prefs.js'
import {
  CHECKLIST_PLAYBACK_RATE,
  createSound,
  SOUND_GAP_MS,
  SOUND_IDLE_MS,
  type SoundDeps,
} from './sound.js'

const played = vi.hoisted(() => ({ count: 0, checklist: 0 }))
vi.mock('./sound.js', async (original) => ({
  ...(await original<typeof import('./sound.js')>()),
  playCompletionSound: () => {
    played.count++
  },
  playChecklistSound: () => {
    played.checklist++
  },
}))

const { toggleChecklistItem, toggleProject, toggleTask } = await import('./taskActions.js')

/** Lets the promises of a `play` run to their end. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function setup(over: Partial<SoundDeps> = {}) {
  const started: unknown[] = []
  const rates: number[] = []
  const context = {
    state: 'running' as AudioContextState,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(async () => {
      context.state = 'running'
    }),
    suspend: vi.fn(async () => {
      context.state = 'suspended'
    }),
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => ({ decoded: data.byteLength })),
    createBufferSource: vi.fn(() => {
      const source = {
        buffer: null as unknown,
        playbackRate: { value: 1 },
        connect: vi.fn(),
        start: vi.fn(),
      }
      source.start.mockImplementation(() => {
        started.push(source.buffer)
        rates.push(source.playbackRate.value)
      })
      return source
    }),
  }
  let now = 1000
  const deps = {
    url: '/complete.wav',
    fetchBytes: vi.fn(async () => new ArrayBuffer(8)),
    newContext: vi.fn(() => context as unknown as AudioContext),
    now: () => now,
    ...over,
  }
  return {
    sound: createSound(deps),
    deps,
    context,
    started,
    rates,
    wait: (ms: number) => {
      now += ms
    },
  }
}

describe('createSound', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('fetches without making an audio context, and plays from the decoded buffer', async () => {
    const { sound, deps, context, started } = setup()
    sound.load()
    expect(deps.fetchBytes).toHaveBeenCalledWith('/complete.wav')
    expect(deps.newContext).not.toHaveBeenCalled()

    sound.play()
    await settle()
    expect(started).toEqual([{ decoded: 8 }])

    // Later sounds reuse the file, the context and the decoded buffer.
    sound.play()
    await settle()
    expect(started).toHaveLength(1) // within the gap: one sound
    expect(deps.fetchBytes).toHaveBeenCalledTimes(1)
    expect(deps.newContext).toHaveBeenCalledTimes(1)
    expect(context.decodeAudioData).toHaveBeenCalledTimes(1)
  })

  it('makes one sound for a burst and a new one after the gap', async () => {
    const { sound, started, wait } = setup()
    for (let i = 0; i < 5; i++) sound.play()
    await settle()
    expect(started).toHaveLength(1)
    wait(SOUND_GAP_MS)
    sound.play()
    await settle()
    expect(started).toHaveLength(2)
  })

  it('plays as recorded by default, and a checklist item two semitones higher', async () => {
    expect(CHECKLIST_PLAYBACK_RATE).toBe(1.122) // spec/entities.md §11
    expect(CHECKLIST_PLAYBACK_RATE).toBeCloseTo(2 ** (2 / 12), 3)
    const { sound, rates, wait } = setup()
    sound.play()
    await settle()
    wait(SOUND_GAP_MS)
    sound.play(CHECKLIST_PLAYBACK_RATE)
    await settle()
    expect(rates).toEqual([1, 1.122])
  })

  it('counts a checklist sound in the same gap as a completion sound', async () => {
    const { sound, started } = setup()
    sound.play(CHECKLIST_PLAYBACK_RATE)
    sound.play()
    await settle()
    expect(started).toHaveLength(1)
  })

  it('wakes a suspended context inside the call, and lets it rest after the sound', async () => {
    const { sound, context, wait } = setup()
    context.state = 'suspended'
    sound.play()
    expect(context.resume).toHaveBeenCalledTimes(1) // before any await: still in the click
    await settle()
    expect(context.suspend).not.toHaveBeenCalled()

    vi.advanceTimersByTime(SOUND_IDLE_MS - 1)
    wait(SOUND_IDLE_MS)
    sound.play() // a sound in time keeps it awake
    vi.advanceTimersByTime(SOUND_IDLE_MS - 1)
    expect(context.suspend).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(context.suspend).toHaveBeenCalledTimes(1)
  })

  it('stays silent, without an error, when the browser has no Web Audio', async () => {
    const { sound, started } = setup({ newContext: () => null })
    expect(() => sound.play()).not.toThrow()
    await settle()
    expect(started).toEqual([])
  })

  it('stays silent when the browser refuses the context, the file or the sound', async () => {
    const refused = setup({
      newContext: () => {
        throw new Error('NotAllowedError')
      },
    })
    expect(() => refused.sound.play()).not.toThrow()
    await settle()

    const blocked = setup()
    blocked.context.state = 'suspended'
    blocked.context.resume.mockRejectedValue(new Error('NotAllowedError'))
    blocked.context.createBufferSource.mockImplementation(() => {
      throw new Error('InvalidStateError')
    })
    expect(() => blocked.sound.play()).not.toThrow()
    await settle()
    expect(blocked.started).toEqual([])
  })

  it('tries the file again at a later sound when it could not be fetched or decoded', async () => {
    const fetchBytes = vi
      .fn<(url: string) => Promise<ArrayBuffer>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new ArrayBuffer(8))
    const { sound, context, started, wait } = setup({ fetchBytes })
    context.decodeAudioData.mockRejectedValueOnce(new Error('EncodingError'))

    sound.play() // not fetched
    await settle()
    wait(SOUND_GAP_MS)
    sound.play() // fetched, not decoded
    await settle()
    expect(started).toEqual([])
    wait(SOUND_GAP_MS)
    sound.play()
    await settle()
    expect(started).toHaveLength(1)
    expect(fetchBytes).toHaveBeenCalledTimes(2)
  })
})

describe('the setting', () => {
  it('is on until it is switched off', () => {
    expect(completionSoundOn()).toBe(true)
    setCompletionSound(false)
    expect(completionSoundOn()).toBe(false)
    setCompletionSound(true)
    expect(completionSoundOn()).toBe(true)
  })
})

describe('when it sounds', () => {
  const writer = () => ({ mutate: vi.fn(), create: vi.fn() }) as unknown as Writer
  const ws = (tasks: ReturnType<typeof newTask>[]) =>
    ({ tasks, today: '2026-12-02' }) as unknown as Snapshot
  beforeEach(() => {
    played.count = 0
    played.checklist = 0
  })

  it('sounds when a task is completed, not when it is reopened', () => {
    const open = newTask({ title: 'Open' })
    toggleTask(writer(), ws([open]), open)
    expect(played.count).toBe(1)

    for (const status of ['completed', 'canceled'] as const) {
      const closed = newTask({ title: 'Closed', status, completedAt: '2026-12-01T10:00:00.000Z' })
      toggleTask(writer(), ws([closed]), closed)
    }
    expect(played.count).toBe(1)
  })

  it('sounds when a project is completed, not when it is reopened', () => {
    toggleProject(writer(), newProject({ title: 'Open' }))
    expect(played.count).toBe(1)
    toggleProject(writer(), newProject({ title: 'Done', status: 'completed' }))
    expect(played.count).toBe(1)
  })

  it('sounds higher when a checklist item is ticked, not when it is unticked', () => {
    const w = writer()
    const open = newChecklistItem({ title: 'Item', taskId: 'T1', order: 'a' })
    toggleChecklistItem(w, open)
    expect(played.checklist).toBe(1)
    expect(played.count).toBe(0)
    expect(w.mutate).toHaveBeenCalledWith('checklistItem', open.id, { done: true })

    const done = { ...open, done: true }
    toggleChecklistItem(w, done)
    expect(played.checklist).toBe(1)
    expect(w.mutate).toHaveBeenLastCalledWith('checklistItem', open.id, { done: false })
  })
})

describe('the sound itself', () => {
  const repo = fileURLToPath(new URL('../../../', import.meta.url))
  const asset = readFileSync(join(repo, 'assets/sounds/complete.wav'))

  it('is what the committed script makes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dingen-sound-'))
    try {
      const out = join(dir, 'a.wav')
      execFileSync(process.execPath, [join(repo, 'scripts/sounds/make.mjs'), '--out', out])
      const made = readFileSync(out)
      expect(made.length).toBe(asset.length)
      // Sample by sample, one step of slack for a JavaScript engine that rounds a sine differently.
      let worst = 0
      for (let i = 44; i < asset.length; i += 2) {
        worst = Math.max(worst, Math.abs(asset.readInt16LE(i) - made.readInt16LE(i)))
      }
      expect(worst).toBeLessThanOrEqual(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('is short, soft and free of clicks', () => {
    expect(asset.toString('ascii', 0, 4)).toBe('RIFF')
    expect(asset.readUInt16LE(22)).toBe(1) // mono
    expect(asset.readUInt32LE(24)).toBe(44100)
    expect(asset.readUInt16LE(34)).toBe(16)
    const n = (asset.length - 44) / 2
    const at = (i: number) => asset.readInt16LE(44 + i * 2) / 32768
    const seconds = n / 44100
    expect(seconds).toBeGreaterThanOrEqual(0.5)
    expect(seconds).toBeLessThanOrEqual(1.5)

    let peak = 0
    let sum = 0
    for (let i = 0; i < n; i++) {
      peak = Math.max(peak, Math.abs(at(i)))
      sum += at(i)
    }
    const db = (x: number) => 20 * Math.log10(x)
    expect(db(peak)).toBeLessThanOrEqual(-11.9) // well below full scale
    expect(db(peak)).toBeGreaterThan(-13)
    expect(Math.abs(sum / n)).toBeLessThan(1e-4) // no DC offset

    // It starts and ends in silence, and both ends are quiet: no click.
    expect(at(0)).toBe(0)
    expect(at(n - 1)).toBe(0)
    const edge = (from: number, to: number) => {
      let m = 0
      for (let i = from; i < to; i++) m = Math.max(m, Math.abs(at(i)))
      return m
    }
    expect(db(edge(0, 88))).toBeLessThan(-40) // the first 2 ms
    expect(db(edge(n - 88, n))).toBeLessThan(-80) // the last 2 ms
  })
})
