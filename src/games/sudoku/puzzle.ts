import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'

export type { Rng } from '../shared/difficulty'

/**
 * The grid, its geometry, and puzzle generation -- everything about Sudoku
 * that is true before a player touches it. What the player does to a puzzle
 * (entries, clashes, solving) is in `game.ts`.
 *
 * Cells are numbered across each row from the top left, 0 to 80.
 */

export type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
export type Value = Digit | null
export type Grid = readonly Value[]

export const SIZE = 9
export const BOX = 3
export const CELLS = SIZE * SIZE
export const DIGITS: readonly Digit[] = [1, 2, 3, 4, 5, 6, 7, 8, 9]

const INDICES = Array.from({ length: CELLS }, (_, i) => i)

export function rowOf(cell: number): number {
  return Math.floor(cell / SIZE)
}

export function columnOf(cell: number): number {
  return cell % SIZE
}

export function boxOf(cell: number): number {
  return Math.floor(rowOf(cell) / BOX) * BOX + Math.floor(columnOf(cell) / BOX)
}

/** True when two different cells share a row, column or box. */
export function sees(a: number, b: number): boolean {
  return (
    a !== b &&
    (rowOf(a) === rowOf(b) ||
      columnOf(a) === columnOf(b) ||
      boxOf(a) === boxOf(b))
  )
}

/** For each cell, the 20 others in its row, column or box. */
export const PEERS: readonly (readonly number[])[] = INDICES.map((i) =>
  INDICES.filter((j) => sees(i, j)),
)

/** The 27 groups that must each hold every digit once: rows, columns, boxes. */
export const UNITS: readonly (readonly number[])[] = [
  ...Array.from({ length: SIZE }, (_, r) =>
    INDICES.filter((i) => rowOf(i) === r),
  ),
  ...Array.from({ length: SIZE }, (_, c) =>
    INDICES.filter((i) => columnOf(i) === c),
  ),
  ...Array.from({ length: SIZE }, (_, b) =>
    INDICES.filter((i) => boxOf(i) === b),
  ),
]

/** `'.'` for an empty cell, digits otherwise -- the shorthand the tests use. */
export function parseGrid(spec: string): Grid {
  if (spec.length !== CELLS) {
    throw new Error(`A grid needs ${CELLS} cells, got ${spec.length}`)
  }
  return [...spec].map((ch) => (ch === '.' ? null : (Number(ch) as Digit)))
}

export function formatGrid(grid: Grid): string {
  return grid.map((v) => (v === null ? '.' : String(v))).join('')
}

// --- Solving ---------------------------------------------------------------

/**
 * The most search steps any one solve or count may take. A well-posed puzzle
 * needs a few hundred at most; the cap only exists so that no grid, however
 * pathological, can freeze the screen. Running out is reported as "not
 * known to be unique", which the generator treats as a reason to keep a cell.
 */
export const SEARCH_BUDGET = 200_000

/** What a search found: its solutions (up to the limit) and whether it ran out of steps. */
interface SearchResult {
  solutions: number[][]
  exhausted: boolean
}

/**
 * Backtracking search over bitmasks, always filling the cell with the fewest
 * candidates. Stops after `limit` solutions. Digit order is shuffled when an
 * rng is given, which is how a random full grid is built.
 */
function search(grid: Grid, limit: number, rng?: Rng): SearchResult {
  const g = grid.map((v) => v ?? 0)
  const rows = Array<number>(SIZE).fill(0)
  const cols = Array<number>(SIZE).fill(0)
  const boxes = Array<number>(SIZE).fill(0)
  const solutions: number[][] = []
  let steps = 0
  let exhausted = false

  for (let i = 0; i < CELLS; i++) {
    if (!g[i]) continue
    const bit = 1 << g[i]
    // A grid that already repeats a digit has no solutions at all.
    if ((rows[rowOf(i)] | cols[columnOf(i)] | boxes[boxOf(i)]) & bit) {
      return { solutions, exhausted }
    }
    rows[rowOf(i)] |= bit
    cols[columnOf(i)] |= bit
    boxes[boxOf(i)] |= bit
  }

  const all = 0b1111111110

  /** Returns true to stop the whole search. */
  function step(): boolean {
    if (++steps > SEARCH_BUDGET) {
      exhausted = true
      return true
    }

    let best = -1
    let bestMask = 0
    let bestCount = SIZE + 1
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue
      const mask = all & ~(rows[rowOf(i)] | cols[columnOf(i)] | boxes[boxOf(i)])
      let count = 0
      for (let m = mask; m; m &= m - 1) count++
      if (count === 0) return false
      if (count < bestCount) {
        best = i
        bestMask = mask
        bestCount = count
        if (count === 1) break
      }
    }

    if (best < 0) {
      solutions.push(g.slice())
      return solutions.length >= limit
    }

    const order = rng ? shuffle(DIGITS, rng) : DIGITS
    const r = rowOf(best)
    const c = columnOf(best)
    const b = boxOf(best)
    for (const d of order) {
      const bit = 1 << d
      if (!(bestMask & bit)) continue
      g[best] = d
      rows[r] |= bit
      cols[c] |= bit
      boxes[b] |= bit
      const stop = step()
      g[best] = 0
      rows[r] &= ~bit
      cols[c] &= ~bit
      boxes[b] &= ~bit
      if (stop) return true
    }
    return false
  }

  step()
  return { solutions, exhausted }
}

function toGrid(values: readonly number[]): Grid {
  return values.map((v) => (v === 0 ? null : (v as Digit)))
}

/**
 * How many solutions `grid` has, counting no further than `limit`. Returns
 * `limit` when the search ran out of budget, so a puzzle that cannot be shown
 * to have one solution is never mistaken for one that does.
 */
export function countSolutions(grid: Grid, limit = 2): number {
  const { solutions, exhausted } = search(grid, limit)
  return exhausted ? limit : solutions.length
}

/** The first solution found, or `null` if there is none. */
export function solve(grid: Grid): Grid | null {
  const { solutions } = search(grid, 1)
  return solutions.length ? toGrid(solutions[0]) : null
}

/**
 * True when the puzzle can be finished using only the two simplest
 * deductions: a cell where only one digit fits ("naked single"), or a digit
 * that fits in only one place in its row, column or box ("hidden single").
 * This is the line between Medium and Hard.
 */
export function solvableBySingles(grid: Grid): boolean {
  const g = [...grid]
  const fits = (i: number, d: Digit) => PEERS[i].every((j) => g[j] !== d)

  let progress = true
  while (progress) {
    progress = false
    for (let i = 0; i < CELLS; i++) {
      if (g[i] !== null) continue
      const options = DIGITS.filter((d) => fits(i, d))
      if (options.length === 0) return false
      if (options.length === 1) {
        g[i] = options[0]
        progress = true
      }
    }
    for (const unit of UNITS) {
      for (const d of DIGITS) {
        if (unit.some((i) => g[i] === d)) continue
        const spots = unit.filter((i) => g[i] === null && fits(i, d))
        if (spots.length === 0) return false
        if (spots.length === 1) {
          g[spots[0]] = d
          progress = true
        }
      }
    }
  }
  return g.every((v) => v !== null)
}

// --- Generating ------------------------------------------------------------

/** The difficulties a puzzle can have. Sudoku has no "Very Easy". */
export type PuzzleDifficulty = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

// Blurbs describe the puzzle, not an opponent: there isn't one.
export const DIFFICULTIES: readonly (DifficultyOption & {
  id: PuzzleDifficulty
})[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Plenty of numbers given. Every cell can be found by simple steps.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Fewer given, still simple steps — but they take more finding.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Few given, and some cells need harder reasoning.',
  },
]

/**
 * How many givens each difficulty aims to leave. Starting points to tune by
 * playing; what is fixed is that each step up gives away fewer.
 */
export const GIVEN_TARGETS: Readonly<Record<PuzzleDifficulty, number>> = {
  easy: 38,
  medium: 32,
  hard: 26,
}

/**
 * How many fresh grids to try before settling for the closest one. A single
 * pass almost always reaches the target; this bounds the rare one that
 * doesn't.
 */
export const GENERATION_ATTEMPTS = 6

export interface Puzzle {
  readonly givens: Grid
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

export function countGivens(grid: Grid): number {
  return grid.filter((v) => v !== null).length
}

/**
 * One attempt: build a random full grid, then empty cells in random order,
 * keeping each removal only if the puzzle still has exactly one solution (and,
 * below Hard, can still be finished by singles alone).
 */
function attempt(difficulty: PuzzleDifficulty, rng: Rng): Puzzle {
  const full = search(Array<Value>(CELLS).fill(null), 1, rng).solutions[0]
  const solution = toGrid(full)
  const puzzle = [...solution]
  const target = GIVEN_TARGETS[difficulty]
  let givens = CELLS

  for (const i of shuffle(INDICES, rng)) {
    if (givens <= target) break
    const kept = puzzle[i]
    puzzle[i] = null
    const ok =
      countSolutions(puzzle, 2) === 1 &&
      (difficulty === 'hard' || solvableBySingles(puzzle))
    if (ok) givens--
    else puzzle[i] = kept
  }

  return { givens: puzzle, solution, difficulty }
}

/**
 * A fresh puzzle at `difficulty`, with exactly one solution. Deterministic
 * for a given rng, and bounded: at most `GENERATION_ATTEMPTS` grids, each
 * check capped by `SEARCH_BUDGET`.
 */
export function generate(difficulty: PuzzleDifficulty, rng: Rng): Puzzle {
  let best: Puzzle | null = null
  for (let n = 0; n < GENERATION_ATTEMPTS; n++) {
    const candidate = attempt(difficulty, rng)
    if (!best || countGivens(candidate.givens) < countGivens(best.givens)) {
      best = candidate
    }
    if (countGivens(best.givens) <= GIVEN_TARGETS[difficulty]) break
  }
  return best as Puzzle
}
