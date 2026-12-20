import { describe, expect, it } from 'vitest'
import { referenceCages, referenceSolution } from './fixtures'
import { CELLS, formatGrid, UNITS, withTotals, type Grid } from './grid'
import {
  combinations,
  countSolutions,
  randomGrid,
  reason,
  search,
  solve,
} from './solver'
import { seededRng } from '../shared/random'

/** True when every row, column and box holds 1 to 9 exactly once. */
function isValidGrid(grid: Grid): boolean {
  return UNITS.every(
    (unit) =>
      unit
        .map((i) => grid[i])
        .sort()
        .join('') === '123456789',
  )
}

/** Every cell its own cage: the solution, given away outright. */
function singles(solution: Grid) {
  return withTotals(
    Array.from({ length: CELLS }, (_, i) => [i]),
    solution,
  )
}

/** Each row one nine-cell cage of 45: says nothing a Sudoku doesn't. */
function rowsOnly(solution: Grid) {
  return withTotals(UNITS.slice(0, 9), solution)
}

describe('combinations', () => {
  it('lists the digit sets that make a total', () => {
    expect(combinations(2, 3)).toEqual([[1, 2]])
    expect(combinations(2, 17)).toEqual([[8, 9]])
    expect(combinations(3, 7)).toEqual([[1, 2, 4]])
    expect(combinations(2, 10)).toHaveLength(4)
    expect(combinations(9, 45)).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9]])
    expect(combinations(1, 5)).toEqual([[5]])
  })

  it('lists nothing for a total no set of that size can make', () => {
    expect(combinations(2, 2)).toEqual([])
    expect(combinations(2, 18)).toEqual([])
    expect(combinations(5, 36)).toEqual([])
  })
})

describe('the reference puzzle', () => {
  it('has exactly one solution, and solves to it', () => {
    const cages = referenceCages()
    expect(countSolutions(cages)).toBe(1)
    expect(solve(cages)).toEqual(referenceSolution())
  })

  it('is only ever filled in correctly by reasoning', () => {
    const solution = referenceSolution()
    for (const how of ['cages', 'sums'] as const) {
      const { grid, broken } = reason(referenceCages(), how)
      expect(broken).toBe(false)
      grid.forEach((v, i) => {
        if (v !== null) expect(v).toBe(solution[i])
      })
    }
  })
})

describe('reason', () => {
  it('finishes a puzzle of single-cell cages', () => {
    const solution = referenceSolution()
    const result = reason(singles(solution), 'cages')
    expect(result.solved).toBe(true)
    expect(result.grid).toEqual(solution)
  })

  it('does not finish a puzzle with more than one answer', () => {
    const result = reason(rowsOnly(referenceSolution()), 'sums')
    expect(result.solved).toBe(false)
    expect(result.broken).toBe(false)
  })

  it('reports cages that contradict each other as broken', () => {
    // Row 1 reads 876951324. Giving the first cell a total of 7 repeats the
    // 7 beside it.
    const cages = singles(referenceSolution()).map((c) =>
      c.cells[0] === 0 ? { ...c, total: 7 } : c,
    )
    expect(reason(cages, 'cages').broken).toBe(true)
    expect(countSolutions(cages)).toBe(0)
  })
})

describe('search', () => {
  it('counts more than one solution for cages that say too little', () => {
    expect(countSolutions(rowsOnly(referenceSolution()))).toBe(2)
  })

  it('finds no solution for cages that cannot all add up', () => {
    const cages = singles(referenceSolution()).map((c, k) =>
      k === 0 ? { ...c, total: c.total === 9 ? 1 : c.total + 1 } : c,
    )
    expect(countSolutions(cages)).toBe(0)
    expect(solve(cages)).toBeNull()
  })

  it('finds nothing for cages that do not cover the board', () => {
    const cages = singles(referenceSolution()).slice(1)
    expect(search(cages).solutions).toHaveLength(0)
  })

  it('gives up within its budget and reports it, never claiming one answer', () => {
    const cages = rowsOnly(referenceSolution())
    const { exhausted, visited } = search(cages, 1000, 5)
    expect(exhausted).toBe(true)
    expect(visited).toBeLessThanOrEqual(5)
  })
})

describe('randomGrid', () => {
  it('fills a valid grid', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(isValidGrid(randomGrid(seededRng(seed)))).toBe(true)
    }
  })

  it('is deterministic for a given rng, and varies between seeds', () => {
    const a = formatGrid(randomGrid(seededRng(7)))
    expect(formatGrid(randomGrid(seededRng(7)))).toBe(a)
    expect(formatGrid(randomGrid(seededRng(8)))).not.toBe(a)
  })
})
