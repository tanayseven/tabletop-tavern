import type { Difficulty, DifficultyOption } from '../shared/difficulty'

/**
 * The grid, its answers and its numbering -- everything about a crossword that
 * is true before a player touches it. What the player does to a grid (letters,
 * selection, solving) is in `game.ts`.
 *
 * Squares are numbered across each row from the top left, 0 to size² - 1.
 */

/** Crossword has three levels, not four: no grid smaller than 5x5 works. */
export type Level = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

export type Direction = 'across' | 'down'

/** The grid's side for each level. Fixed: a level *is* its grid size. */
export const SIZES: Readonly<Record<Level, number>> = {
  easy: 5,
  medium: 7,
  hard: 9,
}

/**
 * Difficulty describes the puzzle, not an opponent: each step up is a bigger
 * grid and less direct clues. The names match Sudoku's.
 */
export const DIFFICULTIES: readonly (DifficultyOption & { id: Level })[] = [
  { id: 'easy', label: 'Easy', blurb: '5x5 grid, plain everyday clues' },
  { id: 'medium', label: 'Medium', blurb: '7x7 grid, less direct clues' },
  {
    id: 'hard',
    label: 'Hard',
    blurb: '9x9 grid, long answers and trickier clues',
  },
]

/** No answer is shorter than this. */
export const MIN_ANSWER = 3

/**
 * A puzzle as it is written: one string per row, `#` for a black square and a
 * capital letter for each white one, and a clue for every answer, keyed by
 * the answer itself -- which works because no answer appears twice.
 */
export interface PuzzleSpec {
  id: string
  level: Level
  rows: readonly string[]
  clues: Readonly<Record<string, string>>
}

export interface Answer {
  direction: Direction
  /** The number printed in its first square. */
  number: number
  /** Its squares, in reading order. */
  cells: readonly number[]
  word: string
  clue: string
}

export interface Puzzle {
  id: string
  level: Level
  size: number
  /** The right letter for each square, or `null` for a black one. */
  solution: readonly (string | null)[]
  /** The number printed in each square, or `null` if none starts there. */
  numbers: readonly (number | null)[]
  /** Every answer: Across in number order, then Down in number order. */
  answers: readonly Answer[]
  /** For each square, the index into `answers` of its Across answer, or -1. */
  across: readonly number[]
  /** For each square, the index into `answers` of its Down answer, or -1. */
  down: readonly number[]
}

export function rowOf(puzzle: Pick<Puzzle, 'size'>, cell: number): number {
  return Math.floor(cell / puzzle.size)
}

export function columnOf(puzzle: Pick<Puzzle, 'size'>, cell: number): number {
  return cell % puzzle.size
}

export function isWhite(puzzle: Puzzle, cell: number): boolean {
  return puzzle.solution[cell] !== null
}

/** The index into `answers` of the answer through `cell` in `direction`. */
export function answerIndexAt(
  puzzle: Puzzle,
  cell: number,
  direction: Direction,
): number {
  return direction === 'across' ? puzzle.across[cell] : puzzle.down[cell]
}

/** Runs of two or more white squares; `analyse` and `problems` both need them. */
function runs(rows: readonly string[]): {
  direction: Direction
  cells: number[]
}[] {
  const size = rows.length
  const white = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < size && c < size && rows[r][c] !== '#'
  const found: { direction: Direction; cells: number[] }[] = []

  for (const direction of ['across', 'down'] as const) {
    const [dr, dc] = direction === 'across' ? [0, 1] : [1, 0]
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        // Only start a run at its first square.
        if (!white(r, c) || white(r - dr, c - dc)) continue
        const cells: number[] = []
        for (let a = r, b = c; white(a, b); a += dr, b += dc) {
          cells.push(a * size + b)
        }
        // A lone square is not an answer; `problems` reports it as a fault.
        if (cells.length > 1) found.push({ direction, cells })
      }
    }
  }
  return found
}

/**
 * Works out the numbering and the answers from a written puzzle.
 *
 * Reading row by row from the top, every white square that starts an Across
 * answer, a Down answer, or both takes the next number from 1. A square that
 * starts both has one number, so "1 Across" and "1 Down" can share a square.
 */
export function analyse(spec: PuzzleSpec): Puzzle {
  const size = spec.rows.length
  const solution = spec.rows.flatMap((row) =>
    [...row].map((ch) => (ch === '#' ? null : ch)),
  )
  const found = runs(spec.rows)

  const starts = new Set(found.map((run) => run.cells[0]))
  const numbers: (number | null)[] = solution.map(() => null)
  let next = 1
  for (let cell = 0; cell < solution.length; cell++) {
    if (starts.has(cell)) numbers[cell] = next++
  }

  const answers: Answer[] = found
    .map(({ direction, cells }) => {
      const word = cells.map((cell) => solution[cell]).join('')
      return {
        direction,
        number: numbers[cells[0]] ?? 0,
        cells,
        word,
        clue: spec.clues[word] ?? '',
      }
    })
    .sort((a, b) =>
      a.direction === b.direction
        ? a.number - b.number
        : a.direction === 'across'
          ? -1
          : 1,
    )

  const across = solution.map(() => -1)
  const down = solution.map(() => -1)
  answers.forEach((answer, index) => {
    const lookup = answer.direction === 'across' ? across : down
    for (const cell of answer.cells) lookup[cell] = index
  })

  return {
    id: spec.id,
    level: spec.level,
    size,
    solution,
    numbers,
    answers,
    across,
    down,
  }
}

/**
 * Everything wrong with a written puzzle, as sentences; empty when it is well
 * formed. The tests run this over every puzzle in the library, so a mistake in
 * a hand-written grid fails the build rather than reaching a player.
 *
 * Whether each answer is a common word is a matter of review rather than
 * geometry, so that check is the test's, against the approved word list.
 */
export function problems(spec: PuzzleSpec): string[] {
  const out: string[] = []
  const size = spec.rows.length

  if (size !== SIZES[spec.level]) {
    out.push(`a ${spec.level} grid is ${SIZES[spec.level]} squares a side`)
  }
  if (spec.rows.some((row) => row.length !== size)) {
    out.push('the grid is not square')
    return out
  }
  if (spec.rows.some((row) => !/^[A-Z#]+$/.test(row))) {
    out.push('a square holds something other than A to Z or #')
  }

  const puzzle = analyse(spec)
  const whites: number[] = []
  for (let cell = 0; cell < size * size; cell++) {
    const mirror = size * size - 1 - cell
    if (isWhite(puzzle, cell) !== isWhite(puzzle, mirror)) {
      out.push('the black squares are not symmetric')
    }
    if (!isWhite(puzzle, cell)) continue
    whites.push(cell)
    if (puzzle.across[cell] === -1 || puzzle.down[cell] === -1) {
      out.push(
        `square ${rowOf(puzzle, cell) + 1},${columnOf(puzzle, cell) + 1} ` +
          'is not in both an Across and a Down answer',
      )
    }
  }

  if (whites.length > 0) {
    const seen = new Set([whites[0]])
    const stack = [whites[0]]
    while (stack.length > 0) {
      const cell = stack.pop()!
      const r = rowOf(puzzle, cell)
      const c = columnOf(puzzle, cell)
      const neighbours = [
        r > 0 ? cell - size : -1,
        r < size - 1 ? cell + size : -1,
        c > 0 ? cell - 1 : -1,
        c < size - 1 ? cell + 1 : -1,
      ]
      for (const n of neighbours) {
        if (n >= 0 && isWhite(puzzle, n) && !seen.has(n)) {
          seen.add(n)
          stack.push(n)
        }
      }
    }
    if (seen.size !== whites.length) {
      out.push('the white squares are not joined up')
    }
  }

  const words = puzzle.answers.map((answer) => answer.word)
  if (new Set(words).size !== words.length) out.push('an answer is repeated')
  for (const answer of puzzle.answers) {
    if (answer.word.length < MIN_ANSWER) {
      out.push(`${answer.word} is under ${MIN_ANSWER} letters`)
    }
    if (!answer.clue) out.push(`${answer.word} has no clue`)
  }
  for (const word of Object.keys(spec.clues)) {
    if (!words.includes(word)) out.push(`the clue for ${word} has no answer`)
  }

  return [...new Set(out)]
}
