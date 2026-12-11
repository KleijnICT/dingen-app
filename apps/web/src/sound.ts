import completeUrl from '../../../assets/sounds/complete.wav?url'
import { completionSoundOn } from './prefs.js'

/**
 * The soft sound when you check something off (spec/entities.md §11). The file is part of the
 * bundle, so it comes from this server, is cached by the service worker and works offline.
 *
 * Played with Web Audio, from a decoded buffer, so there is no delay after the click. A browser
 * only lets a page make sound after the user did something on it; the bytes are fetched when
 * the app starts and decoded at the first click or key press, so the first check already
 * sounds. Whatever goes wrong (no Web Audio, audio blocked, the file missing) is silence, never
 * an error. A tab the browser has muted stays silent by itself: the browser does that, a page
 * cannot see it.
 */

/** A burst of calls (a selection completed at once) makes one sound, not one per task. */
export const SOUND_GAP_MS = 150
/** After this long without a sound the audio output is released until the next one. */
export const SOUND_IDLE_MS = 3000
/**
 * A ticked checklist item plays the same sound two semitones higher (2^(2/12) ≈ 1.122), so it
 * is also about 11% shorter. The spec fixes the number, so every client sounds the same.
 */
export const CHECKLIST_PLAYBACK_RATE = 1.122

type Context = Pick<
  AudioContext,
  'state' | 'resume' | 'suspend' | 'decodeAudioData' | 'createBufferSource' | 'destination'
>

export interface SoundDeps {
  url: string
  fetchBytes: (url: string) => Promise<ArrayBuffer>
  /** `null` where the browser has no Web Audio. */
  newContext: () => Context | null
  now: () => number
}

export interface Sound {
  /** Fetches the file. Safe before any click: makes no audio context. */
  load: () => void
  /** Makes the context and decodes the file; call from a click or key press. */
  warm: () => void
  /** `rate` is the playback rate: 1 as recorded, higher is higher and shorter. */
  play: (rate?: number) => void
}

export function createSound(deps: SoundDeps): Sound {
  let bytes: Promise<ArrayBuffer | null> | null = null
  let context: Context | null = null
  let buffer: Promise<AudioBuffer | null> | null = null
  let lastPlayed = Number.NEGATIVE_INFINITY
  let idle: ReturnType<typeof setTimeout> | null = null

  function fetched(): Promise<ArrayBuffer | null> {
    bytes ??= deps.fetchBytes(deps.url).catch(() => {
      // Offline without a cache, for one: try again at the next sound.
      bytes = null
      return null
    })
    return bytes
  }

  /** Lets go of the audio output a moment after the last sound, so nothing is held open. */
  function restSoon(): void {
    if (idle) clearTimeout(idle)
    idle = setTimeout(() => {
      idle = null
      if (context?.state === 'running') void context.suspend().catch(() => {})
    }, SOUND_IDLE_MS)
  }

  /** The running context and the decoded sound. Must start inside the click that asks for it. */
  function ready(): Promise<AudioBuffer | null> {
    try {
      context ??= deps.newContext()
      if (!context) return Promise.resolve(null)
      const ctx = context
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      restSoon()
      buffer ??= fetched()
        // decodeAudioData empties the buffer it is given; a copy keeps ours for a retry.
        .then((data) => (data ? ctx.decodeAudioData(data.slice(0)) : null))
        .catch(() => null)
        .then((decoded) => {
          if (!decoded) buffer = null
          return decoded
        })
      return buffer
    } catch {
      return Promise.resolve(null)
    }
  }

  return {
    load: () => void fetched(),
    warm: () => void ready(),
    play(rate = 1) {
      const now = deps.now()
      if (now - lastPlayed < SOUND_GAP_MS) return
      lastPlayed = now
      void ready().then((decoded) => {
        if (!decoded || !context) return
        try {
          const source = context.createBufferSource()
          source.buffer = decoded
          source.playbackRate.value = rate
          source.connect(context.destination)
          source.start()
        } catch {
          // No sound, then.
        }
      })
    },
  }
}

let shared: Sound | null = null

function sound(): Sound {
  shared ??= createSound({
    url: completeUrl,
    fetchBytes: async (url) => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`sound: ${res.status}`)
      return res.arrayBuffer()
    },
    newContext: () =>
      typeof AudioContext === 'undefined' ? null : new AudioContext({ latencyHint: 'interactive' }),
    now: () => performance.now(),
  })
  return shared
}

/** The sound for a task or project the user just completed here, when the setting is on. */
export function playCompletionSound(): void {
  if (completionSoundOn()) sound().play()
}

/** The sound for a checklist item the user just ticked here: higher, when the setting is on. */
export function playChecklistSound(): void {
  if (completionSoundOn()) sound().play(CHECKLIST_PLAYBACK_RATE)
}

/** The button in Settings: plays whatever the setting says. */
export function previewCompletionSound(): void {
  sound().play()
}

/**
 * Called once when the app starts: fetches the file and gets the sound ready at the first
 * click or key press, so the first check has no delay. Does nothing while the setting is off.
 */
export function prepareCompletionSound(): void {
  if (!completionSoundOn() || typeof window === 'undefined') return
  sound().load()
  const warm = () => {
    window.removeEventListener('pointerdown', warm, true)
    window.removeEventListener('keydown', warm, true)
    if (completionSoundOn()) sound().warm()
  }
  window.addEventListener('pointerdown', warm, true)
  window.addEventListener('keydown', warm, true)
}
