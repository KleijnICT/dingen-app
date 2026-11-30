// Moved to @dingen/core (review.ts) so every client shares it through the conformance set.
export {
  type ReviewAge,
  reviewAge,
  reviewOpenCount as openCount,
  selectAfterReviewed,
} from '@dingen/core'

import { reviewQueue, type Snapshot } from '@dingen/core'

/**
 * The count beside Review in the sidebar: how many areas and projects are due for review, the
 * length of the review queue. Zero shows no count.
 */
export function reviewCount(ws: Snapshot): number {
  return reviewQueue(ws, ws.today).length
}
