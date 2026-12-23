import { describe, expect, it } from 'vitest'
import { holeAt } from './game'
import { describeMove } from './history'

const from = holeAt(14, 2)

describe('Chinese Checkers history', () => {
  it('names both holes, and counts the jumps of a chain', () => {
    expect(describeMove({ from, to: holeAt(13, 6), jumps: 0, path: [] })).toBe(
      'Row 14, hole 2 to row 13, hole 6',
    )
    expect(describeMove({ from, to: holeAt(12, 6), jumps: 1, path: [] })).toBe(
      'Row 14, hole 2 to row 12, hole 6, 1 jump',
    )
    expect(
      describeMove({ from, to: holeAt(8, 4), jumps: 3, path: [] }),
    ).toMatch(/, 3 jumps$/)
  })
})
