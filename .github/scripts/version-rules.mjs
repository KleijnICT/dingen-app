#!/usr/bin/env node
// Checks the version rules of CONTRIBUTING.md ("Versioning") for the version in package.json.
//
//   node .github/scripts/version-rules.mjs release   in the release workflow: the version must be
//                                                    new and higher than every release so far
//   node .github/scripts/version-rules.mjs ci        on develop and in pull requests: the same
//                                                    rules, for a version that is not released yet
//
// The rules, from 1.0.0 on (compared with the last final release, a tag vX.Y.Z without "-"):
// 1. A bugfix release (same major.minor as that release) changes nothing under spec/, unless
//    every commit that does carries a line "Spec-Correction: <why>".
// 2. The version is a valid version and higher than every tag; a new minor starts at .0 and
//    raises the version of the conformance set.
// 3. In CHANGELOG.md the section of a bugfix release has only "### Fixed" headings.
// 4. "featureSet" in spec/conformance/manifest.json is the version's major.minor.
// Needs the whole history with tags (actions/checkout with fetch-depth: 0).
// VERSION in the environment overrides package.json (for trying it out).

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const mode = process.argv[2]
if (mode !== 'release' && mode !== 'ci') {
  console.error('usage: version-rules.mjs release|ci')
  process.exit(2)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const errors = []
const fail = (message) => errors.push(message)

const PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?$/
const STAGES = { alpha: 0, beta: 1, rc: 2 }

function parse(text) {
  const m = PATTERN.exec(text)
  if (!m) return null
  return {
    text,
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    // A final release sorts after its pre-releases.
    stage: m[4] ? STAGES[m[4]] : 3,
    number: m[5] ? Number(m[5]) : 0,
    final: !m[4],
  }
}

function compare(a, b) {
  for (const key of ['major', 'minor', 'patch', 'stage', 'number']) {
    if (a[key] !== b[key]) return a[key] - b[key]
  }
  return 0
}

const versionText = process.env.VERSION || JSON.parse(readFileSync('package.json', 'utf8')).version
const version = parse(versionText)
if (!version) {
  console.error(
    `::error::${versionText} is not a valid version: <major>.<minor>.<bugfix>, optionally -alpha.N, -beta.N or -rc.N.`,
  )
  process.exit(1)
}

const tags = git('tag', '--list', 'v*')
  .split('\n')
  .filter(Boolean)
  .map((tag) => parse(tag.slice(1)))
  .filter(Boolean)
  .sort(compare)
const released = tags.some((t) => compare(t, version) === 0)

if (mode === 'release') {
  if (released)
    fail(`v${version.text} is already released. Raise the version in package.json on develop.`)
  const highest = tags.at(-1)
  if (highest && compare(version, highest) <= 0 && !released) {
    fail(`${version.text} is not higher than the last release, ${highest.text}.`)
  }
} else if (released) {
  // On develop after a release, before the next version is chosen: nothing to compare yet.
  console.log(`${version.text} is released; the rules apply again once the version is raised.`)
  process.exit(0)
}

const manifestAt = (ref) => {
  try {
    const text = ref
      ? git('show', `${ref}:spec/conformance/manifest.json`)
      : readFileSync('spec/conformance/manifest.json', 'utf8')
    return JSON.parse(text)
  } catch {
    return null
  }
}
const manifest = manifestAt(null)

// Rule 4.
if (version.major >= 1) {
  const expected = `${version.major}.${version.minor}`
  if (manifest?.featureSet !== expected) {
    fail(
      `spec/conformance/manifest.json has featureSet ${JSON.stringify(manifest?.featureSet)}; version ${version.text} needs "${expected}".`,
    )
  }
}

// The last final release before this version: what a bugfix or a new minor is measured against.
const base = tags.filter((t) => t.final && t.major >= 1 && compare(t, version) < 0).at(-1)

if (base) {
  const sameMinor = base.major === version.major && base.minor === version.minor
  if (sameMinor) {
    // Rule 1: a bugfix release corrects the specification at most.
    const log = git(
      'log',
      '--no-merges',
      '--format=%H%x1f%s%x1f%B%x1e',
      `v${base.text}..HEAD`,
      '--',
      'spec/',
    )
    for (const entry of log
      .split('\x1e')
      .map((e) => e.trim())
      .filter(Boolean)) {
      const [hash, subject, body] = entry.split('\x1f')
      if (!/^Spec-Correction:[ \t]*\S/m.test(body)) {
        fail(
          `${hash.slice(0, 7)} "${subject}" changes spec/ in bugfix release ${version.text}. A bugfix release may only correct the specification: add a line "Spec-Correction: <what was wrong>" to the commit message, or make this a new minor.`,
        )
      }
    }
  } else {
    // Rule 2: a new minor starts at .0 and comes with new cases.
    if (version.patch !== 0) {
      fail(
        `${version.text} starts a new feature set after ${base.text}; it must be ${version.major}.${version.minor}.0.`,
      )
    }
    const before = manifestAt(`v${base.text}`)
    if (before && manifest && !(manifest.version > before.version)) {
      fail(
        `A new minor needs a higher conformance set version than ${base.text} had (${before.version}); it is ${manifest.version}.`,
      )
    }
  }
}

// Rule 3: the changelog section of a bugfix release lists fixes only.
if (version.patch > 0) {
  const lines = readFileSync('CHANGELOG.md', 'utf8').split('\n')
  const start = lines.findIndex(
    (l) => l.trim() === `## ${version.text}` || (mode === 'ci' && l.trim() === '## Unreleased'),
  )
  if (start >= 0) {
    const end = lines.findIndex((l, i) => i > start && l.startsWith('## '))
    const section = lines.slice(start + 1, end < 0 ? undefined : end)
    const headings = section.filter((l) => l.startsWith('### ')).map((l) => l.slice(4).trim())
    if (headings.length === 0 && section.some((l) => l.startsWith('- '))) {
      fail(
        `CHANGELOG.md, ${lines[start].trim()}: a bugfix release puts its entries under "### Fixed".`,
      )
    }
    for (const h of headings.filter((h) => h !== 'Fixed')) {
      fail(
        `CHANGELOG.md, ${lines[start].trim()}: "### ${h}" does not belong in bugfix release ${version.text}; that makes it a new minor.`,
      )
    }
  }
}

if (errors.length) {
  for (const e of errors) console.error(`::error::${e}`)
  process.exit(1)
}
console.log(
  `${version.text}: the version rules hold${base ? ` (compared with ${base.text})` : ' (no final release since 1.0.0 to compare with)'}.`,
)
