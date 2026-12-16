import { describe, expect, it } from 'vitest'
import { REFERENCE_LAYOUT, referenceCages, referenceSolution } from './fixtures'
import {
  boxOf,
  cageIndex,
  cageSides,
  CELLS,
  columnOf,
  formatGrid,
  isJoined,
  NEIGHBOURS,
  parseCages,
  parseGrid,
  PEERS,
  pieces,
  rowOf,
  UNITS,
  withTotals,
} from './grid'

describe('geometry', () => {
  it('numbers cells across each row from the top left', () => {
    expect([rowOf(0), columnOf(0), boxOf(0)]).toEqual([0, 0, 0])
    expect([rowOf(80), columnOf(80), boxOf(80)]).toEqual([8, 8, 8])
    expect(boxOf(3 * 9 + 4)).toBe(4)
    expect(boxOf(2 * 9 + 6)).toBe(2)
  })

  it('gives every cell 20 peers and every unit 9 cells', () => {
    expect(PEERS.every((p) => p.length === 20)).toBe(true)
    expect(UNITS).toHaveLength(27)
    expect(UNITS.every((u) => u.length === 9)).toBe(true)
  })

  it('joins cells edge to edge, never at a corner', () => {
    expect([...NEIGHBOURS[0]].sort((a, b) => a - b)).toEqual([1, 9])
    expect(NEIGHBOURS[40]).toHaveLength(4)
    expect(NEIGHBOURS[40]).not.toContain(30) // the corner above-left
    expect(isJoined([0, 1, 10])).toBe(true)
    expect(isJoined([0, 10])).toBe(false)
    expect(pieces([0, 10, 11, 4])).toEqual([[0], [10, 11], [4]])
  })

  it('round-trips the grid shorthand', () => {
    const text = '.'.repeat(80) + '5'
    expect(formatGrid(parseGrid(text))).toBe(text)
    expect(() => parseGrid('123')).toThrow()
  })
})

describe('cages', () => {
  it('reads the doc’s reference layout into joined cages covering every cell once', () => {
    const cages = referenceCages()
    expect(cages).toHaveLength(new Set(REFERENCE_LAYOUT).size)
    const all = cages.flatMap((c) => c.cells).sort((a, b) => a - b)
    expect(all).toEqual(Array.from({ length: CELLS }, (_, i) => i))
    expect(cages.every((c) => isJoined(c.cells))).toBe(true)
    expect(cages.reduce((s, c) => s + c.total, 0)).toBe(405)
  })

  it('keeps each cage’s cells in order, so the first is the top row’s leftmost', () => {
    for (const cage of referenceCages()) {
      const sorted = [...cage.cells].sort((a, b) => a - b)
      expect(cage.cells).toEqual(sorted)
      const top = Math.min(...cage.cells.map(rowOf))
      const leftmost = Math.min(
        ...cage.cells.filter((i) => rowOf(i) === top).map(columnOf),
      )
      expect(cage.cells[0]).toBe(top * 9 + leftmost)
    }
  })

  it('totals each cage from the solution', () => {
    const solution = referenceSolution()
    const [first] = withTotals([[1, 0]], solution)
    expect(first).toEqual({ cells: [0, 1], total: 8 + 7 })
    expect(() => parseCages('ab', solution)).toThrow()
  })

  it('maps cells to cages, and finds the sides that face another cage', () => {
    const cages = referenceCages()
    const cageOf = cageIndex(cages)
    expect(cageOf.every((k) => k >= 0)).toBe(true)
    // Row 1, column 3 is the corner of an L: joined right and down.
    expect(cageSides(cageOf, 2)).toEqual({
      top: true,
      bottom: false,
      left: true,
      right: false,
    })
  })
})
