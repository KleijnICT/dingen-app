import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The sign-in screens wear the website's colours (`.auth-shell` in styles.css). These read the
 * tokens from the stylesheet itself and check them against WCAG AA, light and dark.
 */
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')

/** The custom properties of every `.auth-shell {…}` block, in order: light, then dark. */
function themes(): Record<string, string>[] {
  const blocks = [...css.matchAll(/\.auth-shell \{([^}]*)\}/g)].map((m) => m[1] ?? '')
  return blocks.map((body) =>
    Object.fromEntries(
      [...body.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1] ?? '', m[2] ?? '']),
    ),
  )
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)
}

describe('the colours of the sign-in screens', () => {
  const [light, dark] = themes()

  it('come from the website, in light and in dark', () => {
    expect(light).toMatchObject({
      bg: '#f7f5ed',
      surface: '#fffef9',
      'accent-fill': '#243c35',
    })
    expect(dark).toBeDefined()
  })

  for (const [name, t] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    it(`meet WCAG AA (${name})`, () => {
      const c = t as Record<string, string>
      // Text: 4.5:1 on the card and on the page.
      for (const fg of ['fg', 'muted', 'accent', 'error']) {
        for (const bg of ['surface', 'bg']) {
          const fgHex = c[fg] ?? light?.[fg]
          const bgHex = c[bg]
          expect(fgHex && bgHex, `${fg} on ${bg}`).toBeTruthy()
          expect(
            contrast(fgHex as string, bgHex as string),
            `${fg} on ${bg}`,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }
      // The primary button's text on its fill.
      expect(contrast(c['on-accent'] as string, c['accent-fill'] as string)).toBeGreaterThanOrEqual(
        4.5,
      )
      // Controls and the focus ring: 3:1 against what is around them.
      expect(contrast(c['accent-fill'] as string, c.surface as string)).toBeGreaterThanOrEqual(3)
      expect(contrast(c.accent as string, c.surface as string)).toBeGreaterThanOrEqual(3)
      expect(contrast(c['field-line'] as string, c.surface as string)).toBeGreaterThanOrEqual(3)
      expect(contrast(c['field-line'] as string, c.bg as string)).toBeGreaterThanOrEqual(3)
    })
  }
})
