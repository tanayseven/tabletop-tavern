import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { SHAPE, type Cell, type Shape } from './grid'
import { countSolutions, randomFullGrid, solvableBySingles } from './solver'
import { shuffle } from '../shared/random'

/**
 * Puzzle generation, and the difficulties it is graded by.
 *
 * Here difficulty describes the puzzle rather than an opponent, and a 6x6 grid
 * runs out of room for real difficulty quickly, so there is no Very Easy.
 */
export type PuzzleDifficulty = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

export interface PuzzleDifficultyOption extends DifficultyOption {
  id: PuzzleDifficulty
}

export const DIFFICULTIES: readonly PuzzleDifficultyOption[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'About 20 cells given. Every step can be found by simple looking.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'About 16 cells given. Still no guessing, but harder to spot.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'About 12 cells given, with no promise about the reasoning needed.',
  },
]

/**
 * Givens a generated puzzle aims for. The doc calls these starting points to
 * be tuned by playing; what is fixed is the order -- each step up gives away
 * fewer cells.
 */
export const TARGET_GIVENS: Readonly<Record<PuzzleDifficulty, number>> = {
  easy: 20,
  medium: 16,
  hard: 12,
}

/**
 * Fresh full grids to try before settling for the best attempt. A single
 * pass of removals can strand a puzzle above its target -- every remaining
 * cell is load-bearing for uniqueness or for the simple deductions -- so a
 * few more starts are cheap insurance. Capped, so generation can never run
 * on: each attempt is at most 36 uniqueness checks of a 6x6 grid.
 */
const MAX_ATTEMPTS = 20

export interface Puzzle {
  /** The starting grid: the givens, `null` everywhere else. */
  readonly givens: readonly Cell[]
  /** Kept for tests. The game never shows it or checks entries against it. */
  readonly solution: readonly number[]
}

export function givenCount(puzzle: Puzzle): number {
  return puzzle.givens.filter((c) => c !== null).length
}

/**
 * True when `grid` is a puzzle `difficulty` is allowed to offer: exactly one
 * solution always, and for Easy and Medium, finishable by the two simplest
 * deductions alone.
 */
export function meetsDifficulty(
  grid: readonly Cell[],
  difficulty: PuzzleDifficulty,
  shape: Shape = SHAPE,
): boolean {
  if (countSolutions(grid, 2, shape) !== 1) return false
  return difficulty === 'hard' || solvableBySingles(grid, shape)
}

/** One attempt: a fresh full grid, then removals for as long as they stay legal. */
function attempt(difficulty: PuzzleDifficulty, rng: Rng, shape: Shape): Puzzle {
  const solution = randomFullGrid(rng, shape)
  const grid: Cell[] = [...solution]
  let givens = grid.length
  const target = TARGET_GIVENS[difficulty]

  for (const i of shuffle([...grid.keys()], rng)) {
    if (givens <= target) break
    const kept = grid[i]
    grid[i] = null
    // Every removal is checked, so whatever the loop stops on is a puzzle
    // this difficulty may offer -- never one with two solutions.
    if (meetsDifficulty(grid, difficulty, shape)) givens--
    else grid[i] = kept
  }

  return { givens: grid, solution }
}

/**
 * A new puzzle with exactly one solution. Starts from a random full grid and
 * removes cells one at a time, in random order, keeping each removal only
 * while the puzzle still meets the difficulty's promise.
 */
export function generatePuzzle(
  difficulty: PuzzleDifficulty,
  rng: Rng = Math.random,
  shape: Shape = SHAPE,
): Puzzle {
  const target = TARGET_GIVENS[difficulty]
  let best = attempt(difficulty, rng, shape)
  for (let i = 1; i < MAX_ATTEMPTS && givenCount(best) > target; i++) {
    const next = attempt(difficulty, rng, shape)
    if (givenCount(next) < givenCount(best)) best = next
  }
  return best
}
