/**
 * The buttons of the selection bar and their order (spec/entities.md §11, "The selection
 * bar"): the same on every platform and at every width. Complete stands apart, last, after a
 * gap; when the bar is short of room, the others go into ⋮ in a fixed order.
 */

export type BarButton = 'when' | 'move' | 'tags' | 'assign' | 'delete'

/** Their order in the bar, before ⋮ and the gap; Complete comes after. */
export const BAR_ORDER: readonly BarButton[] = ['when', 'move', 'tags', 'assign', 'delete']

/** Which go into ⋮ first when there is no room. When never goes; nor does Complete. */
export const OVERFLOW_ORDER: readonly BarButton[] = ['assign', 'tags', 'move', 'delete']

/**
 * The buttons that show and those in ⋮, both in bar order, for `slots` places (⋮ takes one
 * when it shows). `present` is the bar's buttons on this client (Assign only with agents).
 */
export function barLayout(
  present: readonly BarButton[],
  slots: number,
): { shown: BarButton[]; more: BarButton[] } {
  const ordered = BAR_ORDER.filter((b) => present.includes(b))
  if (ordered.length <= slots) return { shown: ordered, more: [] }
  const out = new Set<BarButton>()
  for (const b of OVERFLOW_ORDER) {
    if (!ordered.includes(b)) continue
    // One place goes to ⋮ itself.
    if (ordered.length - out.size + 1 <= slots) break
    out.add(b)
  }
  return {
    shown: ordered.filter((b) => !out.has(b)),
    more: ordered.filter((b) => out.has(b)),
  }
}

/** How many places a bar of `width` px has for its buttons, with `reserved` px taken. */
export function barSlots(width: number, reserved: number, button: number): number {
  if (width <= 0) return Number.POSITIVE_INFINITY
  return Math.max(1, Math.floor((width - reserved) / button))
}
