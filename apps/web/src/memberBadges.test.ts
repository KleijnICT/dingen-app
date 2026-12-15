import { describe, expect, it } from 'vitest'
import { MAX_MEMBER_BADGES, memberBadges } from './memberBadges.js'

describe('member badges in the head of a project or area', () => {
  it('shows every member up to three', () => {
    expect(MAX_MEMBER_BADGES).toBe(3)
    expect(memberBadges(0)).toEqual({ shown: 0, more: 0 })
    expect(memberBadges(1)).toEqual({ shown: 1, more: 0 })
    expect(memberBadges(3)).toEqual({ shown: 3, more: 0 })
  })

  it('turns the third place into +N above three', () => {
    expect(memberBadges(4)).toEqual({ shown: 2, more: 2 })
    expect(memberBadges(5)).toEqual({ shown: 2, more: 3 })
    expect(memberBadges(40)).toEqual({ shown: 2, more: 38 })
  })

  it('never shows more places than the maximum', () => {
    for (let n = 0; n < 12; n++) {
      const { shown, more } = memberBadges(n)
      expect(shown + (more > 0 ? 1 : 0)).toBeLessThanOrEqual(MAX_MEMBER_BADGES)
      expect(shown + more).toBe(n)
    }
  })
})
