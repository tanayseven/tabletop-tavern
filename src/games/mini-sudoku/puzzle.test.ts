import { describe, expect, it } from 'vitest'
import { REFERENCE, REFERENCE_SOLUTION } from './fixtures'
import { gridOf, SHAPE, specOf } from './grid'
import {
  DIFFICULTIES,
  generatePuzzle,
  givenCount,
  meetsDifficulty,
  TARGET_GIVENS,
  type PuzzleDifficulty,
} from './puzzle'
import {
  countSolutions,
  randomFullGrid,
  solvableBySingles,
  solve,
} from './solver'
import { seededRng } from '../shared/random'

const LEVELS: readonly PuzzleDifficulty[] = ['easy', 'medium', 'hard']

/** Enough seeds to catch a generator that only *usually* keeps its promise. */
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1)

/** True when `grid` is completely filled and every unit holds 1..6 once. */
function isValidSolution(grid: readonly number[]): boolean {
  return SHAPE.units.every(
    (unit) =>
      [...new Set(unit.map((i) => grid[i]))].sort().join('') === '123456',
  )
}

describe('solver', () => {
  it('finds the reference puzzle has exactly one solution', () => {
    expect(countSolutions(gridOf(REFERENCE), 10)).toBe(1)
    expect(specOf(solve(gridOf(REFERENCE))!)).toBe(REFERENCE_SOLUTION)
  })

  it('finishes the reference puzzle by reasoning alone', () => {
    expect(solvableBySingles(gridOf(REFERENCE))).toBe(true)
  })

  it('counts more than one solution for an under-given puzzle', () => {
    expect(countSolutions(gridOf('.'.repeat(36)), 2)).toBe(2)
  })

  it('finds no solution for a grid that already clashes', () => {
    const clashing = gridOf('11' + '.'.repeat(34))
    expect(countSolutions(clashing, 2)).toBe(0)
    expect(solve(clashing)).toBeNull()
  })

  it('does not call an empty grid solvable by the simple deductions', () => {
    expect(solvableBySingles(gridOf('.'.repeat(36)))).toBe(false)
  })

  it('builds a valid full grid from any seed', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      expect(isValidSolution(randomFullGrid(seededRng(seed)))).toBe(true)
    }
  })
})

describe('generatePuzzle', () => {
  it('only ever offers puzzles with exactly one solution', () => {
    for (const level of LEVELS) {
      for (const seed of SEEDS) {
        const puzzle = generatePuzzle(level, seededRng(seed))
        expect(countSolutions(puzzle.givens, 2), `${level} #${seed}`).toBe(1)
      }
    }
  })

  it('keeps its own solution, and the givens agree with it', () => {
    const puzzle = generatePuzzle('medium', seededRng(7))
    expect(isValidSolution([...puzzle.solution])).toBe(true)
    expect(solve(puzzle.givens)).toEqual(puzzle.solution)
    puzzle.givens.forEach((given, i) => {
      if (given !== null) expect(given).toBe(puzzle.solution[i])
    })
  })

  it('gives each difficulty its own number of givens, fewer at each step up', () => {
    expect(TARGET_GIVENS.easy).toBeGreaterThan(TARGET_GIVENS.medium)
    expect(TARGET_GIVENS.medium).toBeGreaterThan(TARGET_GIVENS.hard)

    for (const seed of SEEDS) {
      const counts = LEVELS.map((level) =>
        givenCount(generatePuzzle(level, seededRng(seed))),
      )
      expect(counts).toEqual(LEVELS.map((level) => TARGET_GIVENS[level]))
    }
  })

  it('makes every Easy and Medium puzzle finishable by the simple deductions', () => {
    for (const level of ['easy', 'medium'] as const) {
      for (const seed of SEEDS) {
        const puzzle = generatePuzzle(level, seededRng(seed))
        expect(solvableBySingles(puzzle.givens), `${level} #${seed}`).toBe(true)
      }
    }
  })

  it('appears in well under a second at every difficulty', () => {
    // A generous ceiling, so a slow CI machine still passes: on a laptop each
    // puzzle takes about a millisecond. A slow device is ten times slower at
    // worst, which still leaves this an order of magnitude under a second.
    for (const level of LEVELS) {
      const start = performance.now()
      for (const seed of SEEDS.slice(0, 20)) {
        generatePuzzle(level, seededRng(seed))
      }
      const each = (performance.now() - start) / 20
      expect(each, level).toBeLessThan(50)
    }
  })

  it('does not deal the same puzzle twice in a row', () => {
    for (const level of LEVELS) {
      const rng = seededRng(42)
      const first = specOf(generatePuzzle(level, rng).givens)
      const second = specOf(generatePuzzle(level, rng).givens)
      expect(second).not.toBe(first)
    }
  })

  it('is deterministic given the same random source', () => {
    expect(generatePuzzle('hard', seededRng(3))).toEqual(
      generatePuzzle('hard', seededRng(3)),
    )
  })

  it('also works from the default random source', () => {
    const puzzle = generatePuzzle('easy')
    expect(meetsDifficulty(puzzle.givens, 'easy')).toBe(true)
  })
})

describe('meetsDifficulty', () => {
  it('refuses any puzzle with more than one solution', () => {
    const open = gridOf('.'.repeat(36))
    for (const level of LEVELS) expect(meetsDifficulty(open, level)).toBe(false)
  })

  it('accepts the reference puzzle at every difficulty', () => {
    for (const level of LEVELS) {
      expect(meetsDifficulty(gridOf(REFERENCE), level)).toBe(true)
    }
  })
})

describe('DIFFICULTIES', () => {
  it('offers Easy, Medium and Hard, in order, and no Very Easy', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(['easy', 'medium', 'hard'])
  })
})
