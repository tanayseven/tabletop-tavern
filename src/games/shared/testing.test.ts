import { describe, expect, it } from 'vitest'
import { seededLcg } from './testing'

describe('seededLcg', () => {
  it('never changes: tests pin positions reached through it', () => {
    const rng = seededLcg(1)
    expect([rng(), rng(), rng()]).toEqual([
      0.23645552527159452, 0.3692706737201661, 0.5042420323006809,
    ])
  })

  it('gives the same sequence for the same seed, within [0, 1)', () => {
    const a = seededLcg(99)
    const b = seededLcg(99)
    for (let i = 0; i < 1000; i++) {
      const x = a()
      expect(x).toBe(b())
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })
})
