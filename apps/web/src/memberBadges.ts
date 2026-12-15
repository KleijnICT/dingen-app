/** At most this many places for member badges in the head of a project or area (spec §4.1). */
export const MAX_MEMBER_BADGES = 3

/**
 * How many member badges to show, and how many members a "+N" stands for.
 * Up to the maximum every member gets a badge; with more, the last place
 * becomes "+N" (four members: two badges and "+2").
 */
export function memberBadges(
  count: number,
  max = MAX_MEMBER_BADGES,
): { shown: number; more: number } {
  if (count <= max) return { shown: count, more: 0 }
  const shown = Math.max(0, max - 1)
  return { shown, more: count - shown }
}
