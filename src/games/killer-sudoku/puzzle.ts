import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  INDICES,
  NEIGHBOURS,
  isJoined,
  pieces,
  withTotals,
  type Cage,
  type Grid,
} from './grid'
import { randomGrid, reason, search, type Reasoning } from './solver'

export type { Rng } from '../shared/difficulty'

/**
 * Puzzle generation: a full grid is filled in at random, carved into cages,
 * and the cages are broken up wherever the puzzle is not yet good enough --
 * where reasoning gets stuck (Easy and Medium) or two answers remain (Hard).
 * What the player does to a puzzle is in `game.ts`.
 */

/** The difficulties a puzzle can have. Like Sudoku, no "Very Easy". */
export type PuzzleDifficulty = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

// Blurbs describe the puzzle, not an opponent: there isn't one.
export const DIFFICULTIES: readonly (DifficultyOption & {
  id: PuzzleDifficulty
})[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Small cages. Every cell can be found without guessing.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Larger cages. No guessing, but it needs the 45 rule.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'The largest cages, and long chains of reasoning.',
  },
]

/**
 * The cage sizes each difficulty carves, before any are broken up. Starting
 * points to tune by playing; what is fixed is that each step up uses larger
 * cages.
 */
export const CAGE_SIZES: Readonly<
  Record<PuzzleDifficulty, { min: number; max: number }>
> = {
  easy: { min: 2, max: 3 },
  medium: { min: 2, max: 4 },
  hard: { min: 3, max: 5 },
}

/**
 * How many single-cell cages a build is happy to stop at. Each step up wants
 * fewer: a single cell is as good as a given.
 */
export const SINGLES_WANTED: Readonly<Record<PuzzleDifficulty, number>> = {
  easy: 6,
  medium: 2,
  hard: 1,
}

/**
 * What a player is promised to need. Hard is absent: it promises only one
 * answer, so it is checked by search instead.
 */
export const REASONING: Readonly<Partial<Record<PuzzleDifficulty, Reasoning>>> =
  {
    easy: 'cages',
    medium: 'sums',
  }

/**
 * How many carvings to try before settling for the one with the fewest
 * single-cell cages. Bounds the work; most builds stop after one or two.
 */
export const GENERATION_ATTEMPTS = 6

export interface Puzzle {
  readonly cages: readonly Cage[]
  readonly solution: Grid
  readonly difficulty: PuzzleDifficulty
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function countSingles(cages: readonly Cage[]): number {
  return cages.filter((c) => c.cells.length === 1).length
}

/**
 * Carves the solved grid into joined cages of the difficulty's sizes, never
 * with a repeated digit in one cage. A cell left alone below the smallest
 * size joins a neighbouring cage that has room and no copy of its digit.
 */
function carve(grid: Grid, level: PuzzleDifficulty, rng: Rng): number[][] {
  const { min, max } = CAGE_SIZES[level]
  const owner = Array<number>(INDICES.length).fill(-1)
  const groups: number[][] = []

  for (const start of shuffle(INDICES, rng)) {
    if (owner[start] >= 0) continue
    const want = min + Math.floor(rng() * (max - min + 1))
    const cage = [start]
    owner[start] = groups.length
    const seen = new Set([grid[start]])
    while (cage.length < want) {
      const options = cage.flatMap((i) =>
        NEIGHBOURS[i].filter((j) => owner[j] < 0 && !seen.has(grid[j])),
      )
      if (options.length === 0) break
      const j = options[Math.floor(rng() * options.length)]
      owner[j] = groups.length
      seen.add(grid[j])
      cage.push(j)
    }
    groups.push(cage)
  }

  for (let k = 0; k < groups.length; k++) {
    if (groups[k].length !== 1 || min <= 1) continue
    const i = groups[k][0]
    for (const j of shuffle(NEIGHBOURS[i], rng)) {
      const other = groups[owner[j]]
      if (other.length < max && other.every((c) => grid[c] !== grid[i])) {
        other.push(i)
        owner[i] = owner[j]
        groups[k] = []
        break
      }
    }
  }
  return groups.filter((g) => g.length > 0)
}

/** Every way to cut `cells` into two joined pieces of at least two cells each. */
function halves(cells: readonly number[]): [number[], number[]][] {
  const out: [number[], number[]][] = []
  const n = cells.length
  // Bit 0 always on the first side, so each cut is listed once.
  for (let mask = 1; mask < 1 << n; mask += 2) {
    const a = cells.filter((_, k) => mask & (1 << k))
    const b = cells.filter((_, k) => !(mask & (1 << k)))
    if (a.length < 2 || b.length < 2) continue
    if (isJoined(a) && isJoined(b)) out.push([a, b])
  }
  return out
}

/**
 * Breaks one cage into smaller ones, giving the solver more to go on. A cage
 * of four or more is cut into two joined pieces where it can be, so no
 * single-cell cage appears; otherwise one cell (from `prefer`, if any are in
 * it) is split off on its own and the rest stays together, one cage per piece.
 */
function split(
  cells: readonly number[],
  prefer: (cell: number) => boolean,
  rng: Rng,
): number[][] {
  const cuts = halves(cells)
  if (cuts.length > 0) return cuts[Math.floor(rng() * cuts.length)]
  const tidy = (c: number) => isJoined(cells.filter((x) => x !== c))
  const ranked = [
    cells.filter((c) => prefer(c) && tidy(c)),
    cells.filter((c) => tidy(c)),
    [...cells],
  ].find((list) => list.length > 0) as number[]
  const cell = ranked[Math.floor(rng() * ranked.length)]
  return [[cell], ...pieces(cells.filter((x) => x !== cell))]
}

/**
 * Splits the largest cage holding an `open` cell (one still in doubt),
 * preferring to split off an open cell. `null` when no cage can be split.
 */
function breakUp(
  groups: number[][],
  open: (cell: number) => boolean,
  rng: Rng,
): number[][] | null {
  const candidates = groups.filter((g) => g.length > 1 && g.some(open))
  if (candidates.length === 0) return null
  const largest = Math.max(...candidates.map((g) => g.length))
  const target = shuffle(
    candidates.filter((g) => g.length === largest),
    rng,
  )[0]
  return [...groups.filter((g) => g !== target), ...split(target, open, rng)]
}

/** At most one round per cell: every split makes one more cage. */
const MAX_ROUNDS = INDICES.length

/**
 * Breaks up cages until reasoning alone can finish the puzzle. Each round
 * splits the largest cage that still has a cell reasoning could not fill.
 */
function settleByReasoning(
  groups: number[][],
  grid: Grid,
  reasoning: Reasoning,
  rng: Rng,
  work: Work,
): Cage[] | null {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const cages = withTotals(groups, grid)
    const result = reason(cages, reasoning)
    work.spent++
    if (result.solved) return cages
    if (result.broken) return null
    const next = breakUp(groups, (i) => result.grid[i] === null, rng)
    if (!next) return null
    groups = next
  }
  return null
}

/**
 * How many positions one Hard uniqueness check may visit before it gives up
 * and the generator simply breaks up a cage instead. Small on purpose: a
 * second answer, when there is one, is usually found within a few dozen.
 */
export const HARD_SEARCH_BUDGET = 60

/**
 * Breaks up cages until exactly one answer is left. Reasoning with the 45
 * rule settles most layouts outright; when it stalls, a short search looks
 * for a second answer, and a cell the two answers disagree on is split off
 * from its cage, which pins it down. If the search cannot decide in time, a
 * cage holding a cell reasoning could not fill is split instead.
 */
function settleBySearch(
  groups: number[][],
  grid: Grid,
  rng: Rng,
  work: Work,
): Cage[] | null {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const cages = withTotals(groups, grid)
    const reasoned = reason(cages, 'sums')
    work.spent++
    if (reasoned.solved) return cages
    if (reasoned.broken) return null
    const { solutions, exhausted, visited } = search(
      cages,
      2,
      HARD_SEARCH_BUDGET,
    )
    work.spent += visited
    if (!exhausted && solutions.length === 1) return cages
    if (!exhausted && solutions.length === 0) return null

    const open =
      solutions.length === 2
        ? (i: number) => solutions[0][i] !== solutions[1][i]
        : (i: number) => reasoned.grid[i] === null
    const next = breakUp(groups, open, rng)
    if (!next) return null
    groups = next
  }
  return null
}

/** Positions solved so far in one build: one per round of reasoning, one per search step. */
interface Work {
  spent: number
}

/**
 * Once a build has spent this much, it takes the best puzzle it has rather
 * than trying another carving. Counted in positions rather than measured in
 * milliseconds, so a build is the same on every device.
 */
export const WORK_BUDGET = 400

function attempt(level: PuzzleDifficulty, rng: Rng, work: Work): Puzzle | null {
  const solution = randomGrid(rng)
  const groups = carve(solution, level, rng)
  const reasoning = REASONING[level]
  const cages = reasoning
    ? settleByReasoning(groups, solution, reasoning, rng, work)
    : settleBySearch(groups, solution, rng, work)
  return cages ? { cages, solution, difficulty: level } : null
}

/**
 * A fresh puzzle at `difficulty`, with exactly one solution -- and, below
 * Hard, one that reasoning alone can finish. Deterministic for a given rng,
 * and bounded: at most `GENERATION_ATTEMPTS` carvings, each settled in at
 * most one round per cell, each round capped by the solver's own budget.
 */
export function generate(difficulty: PuzzleDifficulty, rng: Rng): Puzzle {
  let best: Puzzle | null = null
  const work: Work = { spent: 0 }
  for (let n = 0; n < GENERATION_ATTEMPTS; n++) {
    const candidate = attempt(difficulty, rng, work)
    if (candidate) {
      if (!best || countSingles(candidate.cages) < countSingles(best.cages)) {
        best = candidate
      }
      if (countSingles(best.cages) <= SINGLES_WANTED[difficulty]) break
    }
    if (best && work.spent > WORK_BUDGET) break
  }
  if (best) return best
  // Never reached in practice; but a grid of single-cell cages is always a
  // valid puzzle, so there is always something to offer.
  const solution = randomGrid(rng)
  return {
    cages: withTotals(
      INDICES.map((i) => [i]),
      solution,
    ),
    solution,
    difficulty,
  }
}
