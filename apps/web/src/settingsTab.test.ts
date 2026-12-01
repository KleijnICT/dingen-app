import { describe, expect, it } from 'vitest'
import { parseRoute } from './router.js'
import { SETTINGS_TABS, settingsTabFromSearch } from './settingsTab.js'

describe('the settings tab in a link', () => {
  it('opens Administration for an administrator', () => {
    expect(parseRoute('/account')).toEqual({ kind: 'account' })
    expect(settingsTabFromSearch('?tab=admin', true)).toBe('admin')
    expect(settingsTabFromSearch('?x=1&tab=admin', true)).toBe('admin')
  })

  it('falls back to the first tab for anyone else, and for an unknown or missing tab', () => {
    expect(settingsTabFromSearch('?tab=admin', false)).toBe('general')
    expect(settingsTabFromSearch('?tab=nonsense', true)).toBe('general')
    expect(settingsTabFromSearch('?tab=', true)).toBe('general')
    expect(settingsTabFromSearch('', true)).toBe('general')
  })

  it('opens every other tab by its id', () => {
    for (const id of SETTINGS_TABS) {
      if (id !== 'admin') expect(settingsTabFromSearch(`?tab=${id}`, false)).toBe(id)
    }
  })
})
