#!/usr/bin/env node
// Makes the sound Dingen plays when you check something off, from nothing but arithmetic:
// a handful of decaying sine waves, like a small singing bowl struck once with a soft mallet.
// No samples, no recordings, no dependencies, so the result is original and reproducible.
//
//   node scripts/sounds/make.mjs                      writes assets/sounds/complete.wav (candidate a-short)
//   node scripts/sounds/make.mjs --candidate b --out /tmp/b.wav
//   node scripts/sounds/make.mjs --all <dir>          every candidate as candidate-<name>.wav in <dir>
//   node scripts/sounds/make.mjs --check <file.wav>   measures a file: length, level, fades, tones
//
// See assets/sounds/README.md.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SAMPLE_RATE = 44100
/** The candidate that is written to assets/sounds/complete.wav. */
export const DEFAULT = 'a-short'
/** Peak level of every candidate, in dB relative to full scale. */
export const PEAK_DB = -12

/**
 * A partial is a pair of sine waves a few hertz apart (`beat`), as the two halves of one mode of
 * a real bowl are: together they swell and fade slowly, which is the shimmer. `ratio` is the
 * frequency relative to `base`, `level` the loudness relative to the first partial, `decay` the
 * time in seconds in which it falls to 37 %. High partials are quiet and die fast, so the strike
 * is soft and the tail is warm.
 */
export const CANDIDATES = {
  a: {
    name: 'Small high bowl',
    description:
      'A small singing bowl, struck once: a clear, light tone around E5 with a slow shimmer.',
    seconds: 1.4,
    base: 659.3,
    attack: 0.022,
    release: 0.14,
    partials: [
      { ratio: 1, level: 1, decay: 0.34, beat: 3.1 },
      { ratio: 2.76, level: 0.22, decay: 0.2, beat: 4.7 },
      { ratio: 5.18, level: 0.05, decay: 0.09, beat: 6.3 },
      { ratio: 8.21, level: 0.012, decay: 0.045, beat: 0 },
    ],
  },
  // The same bowl as `a`, damped sooner: every tone as loud at the strike, gone faster.
  'a-short': {
    name: 'Small high bowl, short',
    description: 'The small bowl of candidate a with a shorter tail: the same tone, about 0.9 s.',
    seconds: 0.9,
    base: 659.3,
    attack: 0.022,
    release: 0.11,
    partials: [
      { ratio: 1, level: 1, decay: 0.2, beat: 3.1 },
      { ratio: 2.76, level: 0.22, decay: 0.12, beat: 4.7 },
      { ratio: 5.18, level: 0.05, decay: 0.06, beat: 6.3 },
      { ratio: 8.21, level: 0.012, decay: 0.035, beat: 0 },
    ],
  },
  'a-shorter': {
    name: 'Small high bowl, shorter',
    description: 'The small bowl of candidate a, damped almost at once: about 0.6 s.',
    seconds: 0.6,
    base: 659.3,
    attack: 0.022,
    release: 0.09,
    partials: [
      { ratio: 1, level: 1, decay: 0.125, beat: 3.1 },
      { ratio: 2.76, level: 0.22, decay: 0.08, beat: 4.7 },
      { ratio: 5.18, level: 0.05, decay: 0.045, beat: 6.3 },
      { ratio: 8.21, level: 0.012, decay: 0.03, beat: 0 },
    ],
  },
  b: {
    name: 'Deeper warm bowl',
    description: 'A larger bowl: a low, round tone around G4 that swells once and settles.',
    seconds: 1.5,
    base: 392,
    attack: 0.03,
    release: 0.16,
    partials: [
      { ratio: 1, level: 1, decay: 0.38, beat: 2.1 },
      { ratio: 2.71, level: 0.3, decay: 0.26, beat: 3.4 },
      { ratio: 5.12, level: 0.07, decay: 0.12, beat: 5.2 },
      { ratio: 8.3, level: 0.012, decay: 0.05, beat: 0 },
    ],
  },
  c: {
    name: 'Soft bell, short tail',
    description: 'A small temple bell touched lightly: brighter, around C6, gone within a second.',
    seconds: 1.0,
    base: 1046.5,
    attack: 0.012,
    release: 0.1,
    partials: [
      { ratio: 0.5, level: 0.35, decay: 0.26, beat: 1.6 },
      { ratio: 1, level: 1, decay: 0.2, beat: 0 },
      { ratio: 1.5, level: 0.1, decay: 0.12, beat: 0 },
      { ratio: 2, level: 0.28, decay: 0.11, beat: 2.4 },
      { ratio: 2.67, level: 0.05, decay: 0.06, beat: 0 },
    ],
  },
}

/** Half a cosine from 0 to 1 over 0..1: a fade without a corner. */
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x))

/** The samples of a candidate as numbers between -1 and 1, with the peak at `PEAK_DB`. */
export function synthesise(candidate) {
  const { seconds, base, attack, release, partials } = candidate
  const n = Math.round(seconds * SAMPLE_RATE)
  const out = new Float64Array(n)
  for (const { ratio, level, decay, beat } of partials) {
    const f = base * ratio
    // The two halves of the mode; the second one a little quieter, so the beat never cancels fully.
    const voices = beat > 0 ? [[f - beat / 2, 0.6], [f + beat / 2, 0.4]] : [[f, 1]] // biome-ignore format: a small table
    for (const [freq, share] of voices) {
      const w = (2 * Math.PI * freq) / SAMPLE_RATE
      for (let i = 0; i < n; i++) {
        out[i] += level * share * Math.exp(-i / SAMPLE_RATE / decay) * Math.sin(w * i)
      }
    }
  }
  let peak = 0
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE
    out[i] *= ease(t / attack) * ease((n - 1 - i) / SAMPLE_RATE / release)
    peak = Math.max(peak, Math.abs(out[i]))
  }
  const gain = 10 ** (PEAK_DB / 20) / peak
  for (let i = 0; i < n; i++) out[i] *= gain
  return out
}

/** A fixed stream of numbers in 0..1 (mulberry32), so the dither is the same on every run. */
function random(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A mono 16-bit WAV file. The samples get a little noise (triangular dither, one step wide)
 * before rounding, so the quiet tail fades smoothly instead of turning gritty; the first and
 * last samples, which are silence, stay exactly zero.
 */
export function wav(samples) {
  const next = random(0xd1e9e5)
  const data = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    const dither = samples[i] === 0 ? 0 : next() - next()
    const v = Math.round(samples[i] * 32767 + dither)
    data.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2)
  }
  const head = Buffer.alloc(44)
  head.write('RIFF', 0, 'ascii')
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8, 'ascii')
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20) // PCM
  head.writeUInt16LE(1, 22) // mono
  head.writeUInt32LE(SAMPLE_RATE, 24)
  head.writeUInt32LE(SAMPLE_RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36, 'ascii')
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

export const make = (key) => wav(synthesise(CANDIDATES[key]))

/** Reads a WAV as written by `wav` (mono, 16 bit) back into numbers between -1 and 1. */
export function read(file) {
  const dataAt = file.indexOf('data', 12, 'ascii')
  if (file.toString('ascii', 0, 4) !== 'RIFF' || dataAt < 0) throw new Error('not a WAV file')
  if (file.readUInt16LE(22) !== 1 || file.readUInt16LE(34) !== 16) {
    throw new Error('expected mono, 16 bit')
  }
  const length = file.readUInt32LE(dataAt + 4) / 2
  const samples = new Float64Array(length)
  for (let i = 0; i < length; i++) samples[i] = file.readInt16LE(dataAt + 8 + i * 2) / 32768
  return { sampleRate: file.readUInt32LE(24), samples }
}

const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity)

/** What can be said about a sound without hearing it. */
export function measure({ sampleRate, samples }, withTones = true) {
  const n = samples.length
  let peak = 0
  let peakAt = 0
  let sum = 0
  let squares = 0
  let step = 0
  let clipped = 0
  for (let i = 0; i < n; i++) {
    const a = Math.abs(samples[i])
    if (a > peak) {
      peak = a
      peakAt = i
    }
    if (a >= 32767 / 32768) clipped++
    sum += samples[i]
    squares += samples[i] ** 2
    if (i > 0) step = Math.max(step, Math.abs(samples[i] - samples[i - 1]))
  }
  const edge = (from, to) => {
    let m = 0
    for (let i = from; i < to; i++) m = Math.max(m, Math.abs(samples[i]))
    return m
  }
  const ms = (x) => Math.round((x / 1000) * sampleRate)
  // The strongest tones: a plain Fourier sum on a 2 Hz grid up to 12 kHz, strongest peaks kept.
  const levels = []
  for (let f = 100; withTones && f <= 12000; f += 2) {
    const w = (2 * Math.PI * f) / sampleRate
    let re = 0
    let im = 0
    for (let i = 0; i < n; i += 2) {
      re += samples[i] * Math.cos(w * i)
      im += samples[i] * Math.sin(w * i)
    }
    levels.push([f, Math.hypot(re, im)])
  }
  const top = Math.max(0, ...levels.map(([, v]) => v))
  const tones = levels
    .filter(([, v], i) => v > (levels[i - 1]?.[1] ?? 0) && v >= (levels[i + 1]?.[1] ?? 0))
    .filter(([, v]) => v > top / 300)
    .map(([f, v]) => ({ hz: f, db: Math.round(db(v / top)) }))
  return {
    seconds: n / sampleRate,
    sampleRate,
    peakDb: db(peak),
    peakAtMs: (peakAt / sampleRate) * 1000,
    rmsDb: db(Math.sqrt(squares / n)),
    dcOffset: sum / n,
    clipped,
    first: samples[0],
    last: samples[n - 1],
    /** Loudest sample in the first and the last 2 ms: the click, if there were one. */
    first2msDb: db(edge(0, ms(2))),
    last2msDb: db(edge(n - ms(2), n)),
    /** Level left 100 ms before the end, where the final fade has begun. */
    tailDb: db(edge(n - ms(110), n - ms(100))),
    /** Largest jump between two neighbouring samples, relative to full scale. */
    largestStep: step,
    tones,
  }
}

function report(name, m) {
  const f = (x, d = 1) => x.toFixed(d)
  console.log(`${name}
  length        ${f(m.seconds, 3)} s at ${m.sampleRate} Hz
  peak          ${f(m.peakDb)} dBFS, ${f(m.peakAtMs, 0)} ms after the start
  RMS           ${f(m.rmsDb)} dBFS
  clipped       ${m.clipped} samples
  DC offset     ${m.dcOffset.toExponential(1)}
  first, last   ${m.first}, ${m.last}
  first 2 ms    ${f(m.first2msDb)} dBFS at most
  last 2 ms     ${f(m.last2msDb)} dBFS at most
  100 ms to go  ${f(m.tailDb)} dBFS
  largest step  ${f(m.largestStep, 4)} of full scale${m.tones.length ? `\n  tones         ${m.tones.map((t) => `${t.hz} Hz (${t.db} dB)`).join(', ')}` : ''}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
  const write = (path, key) => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, make(key))
    // The tones take a while to work out; `--check` gives them.
    report(`${path}: ${CANDIDATES[key].name}`, measure(read(readFileSync(path)), false))
  }
  if (args.includes('--check')) {
    report(value('--check'), measure(read(readFileSync(value('--check')))))
  } else if (args.includes('--all')) {
    for (const key of Object.keys(CANDIDATES))
      write(join(value('--all'), `candidate-${key}.wav`), key)
  } else {
    const key = value('--candidate') ?? DEFAULT
    if (!CANDIDATES[key]) throw new Error(`unknown candidate: ${key}`)
    const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
    write(value('--out') ?? join(repo, 'assets', 'sounds', 'complete.wav'), key)
  }
}
