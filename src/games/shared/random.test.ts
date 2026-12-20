import { describe, expect, it } from 'vitest'
import { seededRng, shuffle } from './random'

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

describe('seededRng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = seededRng(42)
    const b = seededRng(42)
    for (let i = 0; i < 100; i++) expect(a()).toBe(b())
  })

  it('never changes: deal and puzzle numbers depend on it bit-for-bit', () => {
    const rng = seededRng(1)
    expect([rng(), rng(), rng()]).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
    ])
    const big = seededRng(123456789)
    expect([big(), big()]).toEqual([0.2577907438389957, 0.9707721115555614])
  })

  it('stays in [0, 1)', () => {
    const rng = seededRng(7)
    for (let i = 0; i < 10_000; i++) {
      const x = rng()
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })
})
