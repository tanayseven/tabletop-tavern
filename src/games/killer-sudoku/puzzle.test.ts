import { describe, expect, it } from 'vitest'
import { CELLS, isJoined, UNITS, type Grid } from './grid'
import {
  CAGE_SIZES,
  countSingles,
  DIFFICULTIES,
  generate,
  SINGLES_WANTED,
  type Puzzle,
  type PuzzleDifficulty,
} from './puzzle'
import { countSolutions, reason, solve } from './solver'
import { seededRng } from '../shared/random'

const LEVELS: PuzzleDifficulty[] = ['easy', 'medium', 'hard']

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

function layout(puzzle: Puzzle): string {
  return puzzle.cages.map((c) => `${c.cells.join(',')}=${c.total}`).join(' ')
}

function averageSize(puzzle: Puzzle): number {
  return CELLS / puzzle.cages.length
}

/** A few puzzles per difficulty, built once and shared by the checks below. */
const SAMPLES: Record<PuzzleDifficulty, Puzzle[]> = {
  easy: [],
  medium: [],
  hard: [],
}
for (const level of LEVELS) {
  for (let seed = 1; seed <= 8; seed++) {
    SAMPLES[level].push(generate(level, seededRng(seed * 97 + level.length)))
  }
}

describe('generate', () => {
  // The promise that would most quietly go wrong, so it gets the most seeds.
  it.each(LEVELS)('gives every %s puzzle exactly one solution', (level) => {
    for (const puzzle of SAMPLES[level]) {
      expect(countSolutions(puzzle.cages)).toBe(1)
      expect(solve(puzzle.cages)).toEqual(puzzle.solution)
      expect(isValidGrid(puzzle.solution)).toBe(true)
      expect(puzzle.difficulty).toBe(level)
    }
  })

  it.each(LEVELS)(
    'totals each %s cage from the solution, with no digit repeated',
    (level) => {
      for (const { cages, solution } of SAMPLES[level]) {
        for (const cage of cages) {
          const digits = cage.cells.map((i) => solution[i] as number)
          expect(digits.reduce((a, b) => a + b, 0)).toBe(cage.total)
          expect(new Set(digits).size).toBe(digits.length)
        }
      }
    },
  )

  it.each(LEVELS)(
    'carves %s cages joined edge to edge, covering every cell once, totalling 405',
    (level) => {
      for (const { cages } of SAMPLES[level]) {
        expect(cages.every((c) => isJoined(c.cells))).toBe(true)
        const all = cages.flatMap((c) => c.cells).sort((a, b) => a - b)
        expect(all).toEqual(Array.from({ length: CELLS }, (_, i) => i))
        expect(cages.reduce((s, c) => s + c.total, 0)).toBe(405)
        // Ascending, so the first cell is the leftmost of the top row.
        for (const c of cages) {
          expect([...c.cells].sort((a, b) => a - b)).toEqual(c.cells)
        }
      }
    },
  )

  it.each(LEVELS)('keeps %s cages within its sizes', (level) => {
    for (const { cages } of SAMPLES[level]) {
      for (const cage of cages) {
        expect(cage.cells.length).toBeLessThanOrEqual(CAGE_SIZES[level].max)
      }
    }
  })

  it('uses larger cages, and no more single cells, at each step up', () => {
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const size = LEVELS.map((l) => mean(SAMPLES[l].map(averageSize)))
    const singles = LEVELS.map((l) =>
      mean(SAMPLES[l].map((p) => countSingles(p.cages))),
    )
    expect(size[0]).toBeLessThan(size[1])
    expect(size[1]).toBeLessThan(size[2])
    expect(singles[0]).toBeGreaterThanOrEqual(singles[1])
    expect(singles[0]).toBeGreaterThanOrEqual(singles[2])
    // The largest size of each step is larger than the one before.
    expect(CAGE_SIZES.easy.max).toBeLessThan(CAGE_SIZES.medium.max)
    expect(CAGE_SIZES.medium.max).toBeLessThan(CAGE_SIZES.hard.max)
    expect(SINGLES_WANTED.easy).toBeGreaterThan(SINGLES_WANTED.medium)
    expect(SINGLES_WANTED.medium).toBeGreaterThan(SINGLES_WANTED.hard)
  })

  it('makes every Easy puzzle finishable with cage digit sets alone', () => {
    for (const { cages, solution } of SAMPLES.easy) {
      const result = reason(cages, 'cages')
      expect(result.solved).toBe(true)
      expect(result.grid).toEqual(solution)
    }
  })

  it('makes every Medium puzzle finishable without guessing, using the 45 rule', () => {
    let needed = 0
    for (const { cages, solution } of SAMPLES.medium) {
      const result = reason(cages, 'sums')
      expect(result.solved).toBe(true)
      expect(result.grid).toEqual(solution)
      if (!reason(cages, 'cages').solved) needed++
    }
    // The 45 rule is really in play: some of them cannot be done without it.
    expect(needed).toBeGreaterThan(0)
  })

  it('is deterministic for a given rng', () => {
    for (const level of LEVELS) {
      const a = generate(level, seededRng(77))
      const b = generate(level, seededRng(77))
      expect(layout(b)).toBe(layout(a))
    }
  })

  it('does not repeat a puzzle twice in a row', () => {
    const rng = seededRng(2024)
    for (const level of LEVELS) {
      const first = generate(level, rng)
      const second = generate(level, rng)
      expect(layout(second)).not.toBe(layout(first))
    }
  })

  // A generous bound rather than a measurement: the doc asks for "well under
  // a second" on a slow device, and CI machines vary.
  it.each(LEVELS)('makes a %s puzzle quickly', (level) => {
    for (let seed = 1; seed <= 3; seed++) {
      const start = performance.now()
      generate(level, seededRng(seed * 31337))
      expect(performance.now() - start).toBeLessThan(500)
    }
  })
})

describe('DIFFICULTIES', () => {
  it('offers Easy, Medium and Hard in that order, with no Very Easy', () => {
    expect(DIFFICULTIES.map((d) => d.label)).toEqual(['Easy', 'Medium', 'Hard'])
  })
})
