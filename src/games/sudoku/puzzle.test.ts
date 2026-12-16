import { describe, expect, it } from 'vitest'
import {
  boxOf,
  CELLS,
  columnOf,
  countGivens,
  countSolutions,
  DIFFICULTIES,
  formatGrid,
  generate,
  GIVEN_TARGETS,
  parseGrid,
  PEERS,
  rowOf,
  solvableBySingles,
  solve,
  UNITS,
  type Grid,
  type PuzzleDifficulty,
  type Rng,
} from './puzzle'

/**
 * The reference puzzle from docs/sudoku.html: a fixed puzzle with exactly one
 * solution, which the design doc's test cases are all built on.
 */
const REFERENCE =
  '6....9.1885..26...49..........8.39643....25...76....3.5.....4...839......245.739.'

const LEVELS: PuzzleDifficulty[] = ['easy', 'medium', 'hard']

/** A small seeded generator, so puzzles vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** True when every row, column and box holds 1 to 9 exactly once. */
function isValidSolution(grid: Grid): boolean {
  return UNITS.every((unit) => {
    const digits = unit.map((i) => grid[i]).sort()
    return digits.join('') === '123456789'
  })
}

describe('geometry', () => {
  it('numbers cells across each row from the top left', () => {
    expect([rowOf(0), columnOf(0), boxOf(0)]).toEqual([0, 0, 0])
    expect([rowOf(80), columnOf(80), boxOf(80)]).toEqual([8, 8, 8])
    // Row 4, column 5 (zero-based 3, 4) sits in the centre box.
    expect(boxOf(3 * 9 + 4)).toBe(4)
    expect(boxOf(2 * 9 + 6)).toBe(2)
  })

  it('gives every cell 20 peers and every unit 9 cells', () => {
    expect(PEERS.every((p) => p.length === 20)).toBe(true)
    expect(UNITS).toHaveLength(27)
    expect(UNITS.every((u) => u.length === 9)).toBe(true)
  })

  it('round-trips the text shorthand', () => {
    expect(formatGrid(parseGrid(REFERENCE))).toBe(REFERENCE)
    expect(() => parseGrid('123')).toThrow()
  })
})

describe('the reference puzzle', () => {
  const grid = parseGrid(REFERENCE)

  it('starts with 49 cells left', () => {
    expect(CELLS - countGivens(grid)).toBe(49)
  })

  it('has exactly one solution', () => {
    expect(countSolutions(grid)).toBe(1)
  })

  it('can be finished by the two simplest deductions alone', () => {
    expect(solvableBySingles(grid)).toBe(true)
  })

  it('solves to a valid grid that keeps every given', () => {
    const solution = solve(grid)
    expect(solution).not.toBeNull()
    expect(isValidSolution(solution!)).toBe(true)
    grid.forEach((v, i) => {
      if (v !== null) expect(solution![i]).toBe(v)
    })
  })
})

describe('solving', () => {
  it('counts more than one solution for a grid with too few givens', () => {
    // A single given leaves the grid wide open.
    const sparse = parseGrid('1' + '.'.repeat(80))
    expect(countSolutions(sparse, 2)).toBe(2)
  })

  it('finds no solution when a digit is already repeated', () => {
    const broken = parseGrid('11' + '.'.repeat(79))
    expect(countSolutions(broken)).toBe(0)
    expect(solve(broken)).toBeNull()
  })

  it('does not credit singles with a puzzle that needs more', () => {
    // Two solutions, so no amount of forced deduction can finish it.
    const open = parseGrid('.'.repeat(81))
    expect(solvableBySingles(open)).toBe(false)
  })
})

describe('generate', () => {
  // The promise that would most quietly go wrong, so it gets the most seeds.
  it.each(LEVELS)(
    'gives every %s puzzle exactly one solution',
    (level) => {
      for (let seed = 1; seed <= 8; seed++) {
        const puzzle = generate(level, seeded(seed * 97 + level.length))
        expect(countSolutions(puzzle.givens)).toBe(1)
        expect(isValidSolution(puzzle.solution)).toBe(true)
        expect(solve(puzzle.givens)).toEqual(puzzle.solution)
        expect(puzzle.difficulty).toBe(level)
      }
    },
    30_000,
  )

  it.each(['easy', 'medium'] as const)(
    'makes every %s puzzle finishable by singles alone',
    (level) => {
      for (let seed = 1; seed <= 8; seed++) {
        const puzzle = generate(level, seeded(seed * 13))
        expect(solvableBySingles(puzzle.givens)).toBe(true)
      }
    },
    30_000,
  )

  it('gives away fewer cells at each step up', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const counts = LEVELS.map((level) =>
        countGivens(generate(level, seeded(seed * 1009)).givens),
      )
      expect(counts[0]).toBeGreaterThan(counts[1])
      expect(counts[1]).toBeGreaterThan(counts[2])
    }
  }, 30_000)

  it('lands on or near each difficulty’s target', () => {
    for (const level of LEVELS) {
      const givens = countGivens(generate(level, seeded(4242)).givens)
      expect(givens).toBeGreaterThanOrEqual(17) // nothing fewer is ever unique
      expect(givens).toBeLessThanOrEqual(GIVEN_TARGETS[level] + 2)
    }
  })

  it('keeps the givens consistent with the solution', () => {
    const puzzle = generate('medium', seeded(5))
    puzzle.givens.forEach((v, i) => {
      if (v !== null) expect(puzzle.solution[i]).toBe(v)
    })
  })

  it('is deterministic for a given rng', () => {
    const a = generate('hard', seeded(77))
    const b = generate('hard', seeded(77))
    expect(formatGrid(a.givens)).toBe(formatGrid(b.givens))
  })

  it('does not repeat a puzzle twice in a row', () => {
    const rng = seeded(2024)
    for (const level of LEVELS) {
      const first = generate(level, rng)
      const second = generate(level, rng)
      expect(formatGrid(second.givens)).not.toBe(formatGrid(first.givens))
    }
  })

  // A generous bound rather than a measurement: the doc asks for "well under
  // a second" on a slow device, and CI machines vary.
  it.each(LEVELS)('makes a %s puzzle quickly', (level) => {
    for (let seed = 1; seed <= 3; seed++) {
      const start = performance.now()
      generate(level, seeded(seed * 31337))
      expect(performance.now() - start).toBeLessThan(500)
    }
  })
})

describe('DIFFICULTIES', () => {
  it('offers Easy, Medium and Hard in that order, with no Very Easy', () => {
    expect(DIFFICULTIES.map((d) => d.label)).toEqual(['Easy', 'Medium', 'Hard'])
  })

  it('aims for fewer givens at each step up', () => {
    expect(GIVEN_TARGETS.easy).toBeGreaterThan(GIVEN_TARGETS.medium)
    expect(GIVEN_TARGETS.medium).toBeGreaterThan(GIVEN_TARGETS.hard)
  })
})
