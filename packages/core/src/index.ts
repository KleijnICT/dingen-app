/**
 * Gedeeld domeinmodel en sync-protocol van Dingen.
 * Dit pakket doet geen IO: geen database, geen netwerk, geen DOM.
 */

export const APP_NAME = 'Dingen'

export interface HealthStatus {
  status: 'ok'
  app: typeof APP_NAME
  version: string
  /** Short commit hash of the build, or null when unknown. */
  build: string | null
  database: 'ok'
  sqliteVersion: string
  /** The sync protocol this server speaks (see `SYNC_PROTOCOL`). */
  syncProtocol: number
}

export * from './actions.js'
export * from './backup.js'
// --- agenda ---
export * from './calendar.js'
export * from './dates.js'
export * from './dayparts.js'
export * from './duration.js'
export * from './entities.js'
export * from './factories.js'
export * from './hlc.js'
export * from './ids.js'
export * from './members.js'
export * from './order.js'
export * from './protocol.js'
// --- herinneringen ---
export * from './reminders.js'
export * from './repeat.js'
export * from './review.js'
export * from './search.js'
export * from './sync.js'
export * from './tagCleanup.js'
export * from './tags.js'
export * from './tagTree.js'
export * from './today.js'
export * as views from './views.js'
