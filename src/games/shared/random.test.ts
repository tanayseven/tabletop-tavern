import { describe, expect, it } from 'vitest'
import { shuffle } from './random'

describe('shuffle', () => {
  it('keeps every item exactly once and leaves the input untouched', () => {
    const items = [1, 2, 3, 4, 5, 6, 7]
    for (const r of [0, 0.3, 0.7, 0.999]) {
      const out = shuffle(items, () => r)
      expect([...out].sort()).toEqual(items)
    }
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('is deterministic for the same rng', () => {
    const items = Array.from({ length: 52 }, (_, i) => i)
    expect(shuffle(items, () => 0.7)).toEqual(shuffle(items, () => 0.7))
  })

  it('swaps from the back, as Fisher-Yates does', () => {
    // With rng() = 0 every step swaps position i with position 0.
    expect(shuffle(['a', 'b', 'c', 'd'], () => 0)).toEqual(['b', 'c', 'd', 'a'])
  })
})
