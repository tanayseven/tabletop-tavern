import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'

export type { Rng } from '../shared/difficulty'

/**
 * The hidden picture, its clues, and puzzle generation -- everything about a
 * Nonogram that is true before the player touches it. What the player does to
 * a puzzle (marks, clue feedback, solving) is in `game.ts`.
 *
 * Cells are numbered across each row from the top left, 0 to size² - 1. A
 * line is a row or a column, read left to right or top to bottom.
 */

/** Three levels, not four: a grid smaller than 5 by 5 gives itself away. */
export type PuzzleDifficulty = Exclude<Difficulty, 'very-easy'>

export interface PuzzleDifficultyOption extends DifficultyOption {
  id: PuzzleDifficulty
  /** Cells along each side. */
  size: number
}

export const DIFFICULTIES: readonly PuzzleDifficultyOption[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: '5 by 5 — most lines settle on the first pass',
    size: 5,
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: '8 by 8 — several passes between rows and columns',
    size: 8,
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: '10 by 10 — one cell often unlocks a crossing line',
    size: 10,
  },
]

export function sizeOf(difficulty: PuzzleDifficulty): number {
  return DIFFICULTIES.find((d) => d.id === difficulty)?.size ?? 5
}

/** Run lengths in order. A line with no shaded cells has the clue `[0]`. */
export type Clue = readonly number[]

/** `true` for a shaded cell of the hidden picture. */
export type Solution = readonly boolean[]

export interface Puzzle {
  readonly size: number
  readonly solution: Solution
  readonly rows: readonly Clue[]
  readonly columns: readonly Clue[]
}

/** The cell indices of row `r`, left to right. */
export function rowCells(size: number, r: number): number[] {
  return Array.from({ length: size }, (_, c) => r * size + c)
}

/** The cell indices of column `c`, top to bottom. */
export function columnCells(size: number, c: number): number[] {
  return Array.from({ length: size }, (_, r) => r * size + c)
}

/** The clue a line of shaded (`true`) and empty cells would carry. */
export function clueOf(line: readonly boolean[]): number[] {
  const runs: number[] = []
  let run = 0
  for (const shaded of line) {
    if (shaded) run++
    else if (run) {
      runs.push(run)
      run = 0
    }
  }
  if (run) runs.push(run)
  return runs.length ? runs : [0]
}

export function sameClue(a: Clue, b: Clue): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

/** A puzzle whose clues are read off `solution`. */
export function puzzleFrom(size: number, solution: Solution): Puzzle {
  return {
    size,
    solution,
    rows: Array.from({ length: size }, (_, r) =>
      clueOf(rowCells(size, r).map((i) => solution[i])),
    ),
    columns: Array.from({ length: size }, (_, c) =>
      clueOf(columnCells(size, c).map((i) => solution[i])),
    ),
  }
}

/** `'#'` for a shaded cell, `'.'` for an empty one, one string per row. */
export function parsePuzzle(rows: readonly string[]): Puzzle {
  const size = rows.length
  for (const row of rows) {
    if (row.length !== size) {
      throw new Error(`A ${size}-row puzzle needs rows of ${size}, got ${row}`)
    }
  }
  return puzzleFrom(
    size,
    rows.flatMap((row) => [...row].map((ch) => ch === '#')),
  )
}

/**
 * A fixed 5 by 5 puzzle with one solution, reachable one line at a time --
 * the tests' known-good case. A little house.
 */
export const REFERENCE_PUZZLE: Puzzle = parsePuzzle([
  '..#..',
  '.###.',
  '#####',
  '.#.#.',
  '.###.',
])

// --- Line reasoning --------------------------------------------------------

/**
 * Every arrangement of `size` cells, as a bit mask (bit `i` is cell `i`),
 * grouped by the clue it carries. At most 2^10 = 1024 masks, built once per
 * size, which is what makes listing arrangements cheap enough at these sizes.
 * Larger grids would need runs placed directly instead -- see the doc.
 */
const arrangementCache = new Map<number, Map<string, readonly number[]>>()

function arrangements(size: number): Map<string, readonly number[]> {
  let bySize = arrangementCache.get(size)
  if (bySize) return bySize
  const grouped = new Map<string, number[]>()
  for (let mask = 0; mask < 1 << size; mask++) {
    const line = Array.from({ length: size }, (_, i) => (mask & (1 << i)) !== 0)
    const key = clueOf(line).join(' ')
    const list = grouped.get(key)
    if (list) list.push(mask)
    else grouped.set(key, [mask])
  }
  bySize = grouped
  arrangementCache.set(size, bySize)
  return bySize
}

/** A cell the reasoning has settled (`true` shaded, `false` empty), or `null`. */
export type Known = boolean | null

/**
 * Settles cells one line at a time: for each row and column, every
 * arrangement of its clue that agrees with the cells already known is kept,
 * and a cell all of them agree on is settled. Repeats until nothing changes.
 *
 * This only ever deduces what is forced, so if it settles every cell the
 * clues have exactly one solution, and the player can reach it without a
 * guess. Returns `null` if the clues contradict themselves.
 */
export function solveByLines(
  size: number,
  rows: readonly Clue[],
  columns: readonly Clue[],
): Known[] | null {
  const known: Known[] = Array<Known>(size * size).fill(null)
  const table = arrangements(size)
  const lines = [
    ...rows.map((clue, r) => ({ cells: rowCells(size, r), clue })),
    ...columns.map((clue, c) => ({ cells: columnCells(size, c), clue })),
  ].map((line) => ({
    cells: line.cells,
    candidates: table.get(line.clue.join(' ')) ?? [],
  }))

  const full = (1 << size) - 1
  let changed = true
  while (changed) {
    changed = false
    for (const line of lines) {
      let shaded = 0
      let empty = 0
      line.cells.forEach((cell, i) => {
        if (known[cell] === true) shaded |= 1 << i
        else if (known[cell] === false) empty |= 1 << i
      })
      line.candidates = line.candidates.filter(
        (m) => (m & shaded) === shaded && (m & empty) === 0,
      )
      if (line.candidates.length === 0) return null

      // Bits every candidate shades, and bits every candidate leaves empty.
      let always = full
      let never = full
      for (const m of line.candidates) {
        always &= m
        never &= ~m
      }
      line.cells.forEach((cell, i) => {
        if (known[cell] !== null) return
        if (always & (1 << i)) known[cell] = true
        else if (never & (1 << i)) known[cell] = false
        else return
        changed = true
      })
    }
  }
  return known
}

/** True when line-by-line reasoning alone finishes the puzzle. */
export function solvableByLines(puzzle: Puzzle): boolean {
  const known = solveByLines(puzzle.size, puzzle.rows, puzzle.columns)
  return known !== null && known.every((v) => v !== null)
}

// --- Generation ------------------------------------------------------------

/** "A little over half" of each generated grid is shaded. */
export const SHADED_SHARE = 0.58

/**
 * Random grids tried before giving up. Each try takes well under a
 * millisecond and about four in five random grids pass even at 10 by 10,
 * so the cap is never reached in practice; it only exists so that no run of
 * bad luck can freeze the screen.
 */
export const MAX_ATTEMPTS = 2000

/**
 * A fresh puzzle at `difficulty`: a random grid, kept only if it can be
 * finished one line at a time -- which also proves it has one solution.
 * `avoid` is the puzzle just played, so New Puzzle never repeats it.
 */
export function generate(
  difficulty: PuzzleDifficulty,
  rng: Rng = Math.random,
  avoid?: Puzzle,
): Puzzle {
  const size = sizeOf(difficulty)
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const solution = Array.from(
      { length: size * size },
      () => rng() < SHADED_SHARE,
    )
    if (avoid && sameSolution(avoid.solution, solution)) continue
    const puzzle = puzzleFrom(size, solution)
    if (solvableByLines(puzzle)) return puzzle
  }
  // Unreachable in practice. A staircase is always solvable by lines: the
  // top row is full, and each column's lone run then settles the next row.
  return puzzleFrom(
    size,
    Array.from({ length: size * size }, (_, i) => {
      const r = Math.floor(i / size)
      return i % size >= r
    }),
  )
}

function sameSolution(a: Solution, b: Solution): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}
