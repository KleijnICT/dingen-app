/** The tabs of the settings window, in order. `admin` is for administrators only. */
export const SETTINGS_TABS = [
  'general',
  'account',
  'agents',
  'tags',
  'calendars',
  'data',
  'admin',
  'about',
] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

/**
 * The tab a link like `/account?tab=admin` opens the settings on (the link in
 * the mail about an invitation request). An unknown tab, or `admin` for
 * someone who is not an administrator, gives the first tab.
 */
export function settingsTabFromSearch(search: string, isAdmin: boolean): SettingsTab {
  const value = new URLSearchParams(search).get('tab')
  const tab = SETTINGS_TABS.find((id) => id === value)
  if (!tab || (tab === 'admin' && !isAdmin)) return 'general'
  return tab
}
