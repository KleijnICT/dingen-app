import { describe, expect, it } from 'vitest'
import type { Daypart } from './entities.js'
import { todaySections } from './today.js'

const t = (id: string, daypart: Daypart | null) => ({ id, daypart })

describe('todaySections', () => {
  it('puts only the evening in This Evening, each section in the order given', () => {
    const sections = todaySections([
      t('a', 'evening'),
      t('b', null),
      t('c', 'morning'),
      t('d', 'afternoon'),
      t('e', 'evening'),
    ])
    expect(sections.day.map((x) => x.id)).toEqual(['b', 'c', 'd'])
    expect(sections.evening.map((x) => x.id)).toEqual(['a', 'e'])
  })

  it('has two empty sections without tasks', () => {
    expect(todaySections([])).toEqual({ day: [], evening: [] })
  })
})
