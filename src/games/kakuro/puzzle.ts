import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { FALLBACKS } from './fixtures'

export type { Rng } from '../shared/difficulty'

/**
 * The board, its runs, the solver and puzzle generation -- everything about
 * Kakuro that is true before a player touches it. What the player does to a
 * puzzle (entries, repeats, totals, solving) is in `game.ts`.
 *
 * Squares are numbered across each row from the top left, dark squares
 * included, so square `r * size + c` is row `r`, column `c`.
 */

export type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
export type Value = Digit | null
export const DIGITS: readonly Digit[] = [1, 2, 3, 4, 5, 6, 7, 8, 9]

/** A Kakuro puzzle has no opponent, so only three of the shared names apply. */
export type PuzzleDifficulty = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

export type RunDirection = 'across' | 'down'

/** An unbroken line of white squares, and the total its digits must make. */
export interface Run {
  readonly direction: RunDirection
  readonly cells: readonly number[]
  /** The dark square just before the run, which shows its total. */
  readonly clue: number
  readonly total: number
}

/**
 * What the player is shown: which squares are white, and every run with its
 * total. Deliberately no solution -- see `Puzzle`.
 */
export interface Board {
  readonly size: number
  readonly white: readonly boolean[]
  readonly runs: readonly Run[]
  /** For each square, the index in `runs` of its across run, or -1 if dark. */
  readonly across: readonly number[]
  /** For each square, the index in `runs` of its down run, or -1 if dark. */
  readonly down: readonly number[]
}

export interface Puzzle {
  readonly board: Board
  /** The one solution: a digit on every white square, `null` on dark ones. */
  readonly solution: readonly Value[]
  readonly difficulty: PuzzleDifficulty
}

export const DIFFICULTIES: readonly (DifficultyOption & {
  id: PuzzleDifficulty
})[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'A small board. Every square can be found by simple steps.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'A larger board, still simple steps — but they take more finding.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'The largest board, and some squares need harder reasoning.',
  },
]

export interface Spec {
  /** Squares along each side, clue squares included. */
  readonly size: number
  /** The range of white squares to aim for. */
  readonly whites: readonly [number, number]
  readonly maxRun: number
}

/**
 * Starting points to tune by playing, not fixed numbers. What is fixed is the
 * order: each step up is a larger board with more squares to fill. Runs stop
 * at six, well short of the nine the rules allow, because a long run with a
 * middling total has dozens of digit sets and is slow to prove unique.
 */
export const SPECS: Readonly<Record<PuzzleDifficulty, Spec>> = {
  easy: { size: 6, whites: [15, 18], maxRun: 5 },
  medium: { size: 8, whites: [28, 34], maxRun: 6 },
  hard: { size: 10, whites: [38, 48], maxRun: 6 },
}

// --- Digit sets --------------------------------------------------------------

/** A set of digits as bits: digit d is bit d, so masks run up to 0b1111111110. */
export type Mask = number

const ALL: Mask = 0b1111111110

const BITS = Array.from({ length: 1024 }, (_, m) => {
  let n = 0
  for (let x = m; x; x &= x - 1) n++
  return n
})

function bit(d: number): Mask {
  return 1 << d
}

function isSingle(m: Mask): boolean {
  return m !== 0 && (m & (m - 1)) === 0
}

/** The digit of a single-digit mask. */
function digitOf(m: Mask): Digit {
  return (31 - Math.clz32(m)) as Digit
}

function digitsIn(m: Mask): Digit[] {
  return DIGITS.filter((d) => m & bit(d))
}

/**
 * `COMBOS[length][total]`: every set of distinct digits of that size making
 * that total. Two squares making 3 have exactly one, {1, 2}.
 */
const COMBOS: readonly (readonly (readonly Mask[])[])[] = (() => {
  const table: Mask[][][] = Array.from({ length: 10 }, () =>
    Array.from({ length: 46 }, () => []),
  )
  for (let m = 2; m <= ALL; m += 2) {
    let total = 0
    for (const d of DIGITS) if (m & bit(d)) total += d
    table[BITS[m]][total].push(m)
  }
  return table
})()

/** `UNION[length][total]`: every digit any of those sets uses. */
const UNION: readonly (readonly Mask[])[] = COMBOS.map((byTotal) =>
  byTotal.map((sets) => sets.reduce((a, m) => a | m, 0)),
)

/** The digit sets a run of `length` squares could use to make `total`. */
export function combinations(length: number, total: number): Digit[][] {
  return (COMBOS[length]?.[total] ?? [])
    .map(digitsIn)
    .sort((a, b) => a.join().localeCompare(b.join()))
}

// --- Board shape -------------------------------------------------------------

function runsOf(
  size: number,
  white: readonly boolean[],
): { direction: RunDirection; cells: number[]; clue: number }[] {
  const runs: { direction: RunDirection; cells: number[]; clue: number }[] = []
  for (const direction of ['across', 'down'] as const) {
    const step = direction === 'across' ? 1 : size
    for (let i = 0; i < size * size; i++) {
      if (!white[i]) continue
      const r = Math.floor(i / size)
      const c = i % size
      const startsHere =
        direction === 'across'
          ? c === 0 || !white[i - 1]
          : r === 0 || !white[i - size]
      if (!startsHere) continue
      const cells = [i]
      for (;;) {
        const last = cells[cells.length - 1]
        const atEdge =
          direction === 'across'
            ? (last % size) + 1 >= size
            : Math.floor(last / size) + 1 >= size
        if (atEdge || !white[last + step]) break
        cells.push(last + step)
      }
      runs.push({ direction, cells, clue: i - step })
    }
  }
  return runs
}

/**
 * True when `white` is a shape a puzzle may have: the top row and left column
 * dark, every white square in an across run and a down run of at least two,
 * no run longer than `maxRun`, and all the white squares joined up.
 */
export function isValidShape(
  size: number,
  white: readonly boolean[],
  maxRun = 9,
): boolean {
  for (let i = 0; i < size; i++) {
    if (white[i] || white[i * size]) return false
  }
  const runs = runsOf(size, white)
  const covered = new Map<number, number>()
  for (const run of runs) {
    if (run.cells.length < 2 || run.cells.length > maxRun) return false
    for (const c of run.cells) covered.set(c, (covered.get(c) ?? 0) + 1)
  }
  const whites = white.flatMap((w, i) => (w ? [i] : []))
  if (whites.length === 0) return false
  if (whites.some((i) => covered.get(i) !== 2)) return false
  return connected(size, white, whites)
}

function connected(
  size: number,
  white: readonly boolean[],
  whites: readonly number[],
): boolean {
  const seen = new Set([whites[0]])
  const stack = [whites[0]]
  while (stack.length) {
    const i = stack.pop()!
    const r = Math.floor(i / size)
    const c = i % size
    const next = [
      r > 0 ? i - size : -1,
      r < size - 1 ? i + size : -1,
      c > 0 ? i - 1 : -1,
      c < size - 1 ? i + 1 : -1,
    ]
    for (const j of next) {
      if (j >= 0 && white[j] && !seen.has(j)) {
        seen.add(j)
        stack.push(j)
      }
    }
  }
  return seen.size === whites.length
}

/** Builds the board a solution grid implies: its runs, and their totals. */
export function boardOf(size: number, solution: readonly Value[]): Board {
  const white = solution.map((v) => v !== null)
  const across = Array<number>(size * size).fill(-1)
  const down = Array<number>(size * size).fill(-1)
  const runs: Run[] = runsOf(size, white).map((run, index) => {
    for (const c of run.cells) {
      ;(run.direction === 'across' ? across : down)[c] = index
    }
    return {
      ...run,
      total: run.cells.reduce((sum, c) => sum + (solution[c] ?? 0), 0),
    }
  })
  return { size, white, runs, across, down }
}

/**
 * The shorthand the tests and fixtures use: one string per row, `.` for a
 * dark square and the solution digit for a white one.
 */
export function parsePuzzle(
  rows: readonly string[],
  difficulty: PuzzleDifficulty = 'easy',
): Puzzle {
  const size = rows.length
  if (rows.some((row) => row.length !== size)) {
    throw new Error('A Kakuro board must be square')
  }
  const solution: Value[] = rows
    .join('')
    .split('')
    .map((ch) => (ch === '.' ? null : (Number(ch) as Digit)))
  return { board: boardOf(size, solution), solution, difficulty }
}

export function formatSolution(puzzle: Puzzle): string[] {
  const { size } = puzzle.board
  return Array.from({ length: size }, (_, r) =>
    puzzle.solution
      .slice(r * size, (r + 1) * size)
      .map((v) => (v === null ? '.' : String(v)))
      .join(''),
  )
}

// --- The solvers' view of a board --------------------------------------------

/**
 * A board as the solvers read it: runs by index, and their totals in an array
 * of their own. Generation changes one digit at a time, and keeping totals
 * apart lets it update two numbers instead of rebuilding the board.
 */
interface Frame {
  readonly size: number
  readonly white: readonly boolean[]
  /** The white squares, in reading order. */
  readonly whites: readonly number[]
  readonly cells: readonly (readonly number[])[]
  readonly totals: number[]
  readonly across: readonly number[]
  readonly down: readonly number[]
}

function frameOf(board: Board): Frame {
  return {
    size: board.size,
    white: board.white,
    whites: board.white.flatMap((w, i) => (w ? [i] : [])),
    cells: board.runs.map((run) => run.cells),
    totals: board.runs.map((run) => run.total),
    across: board.across,
    down: board.down,
  }
}

// --- Solving by search -------------------------------------------------------

/**
 * The most search steps one count may take. A well-posed puzzle takes a few
 * dozen; the cap only exists so that no shape, however unlucky, can freeze
 * the screen. Running out counts as "not proven unique".
 */
export const SEARCH_BUDGET = 1000

/**
 * Narrows every square's candidates using each run's digit sets, until
 * nothing changes. Sound -- it never removes a digit a solution could use --
 * and returns `false` the moment a square is left with none.
 */
function propagate(frame: Frame, cand: Uint16Array): boolean {
  const { cells, totals } = frame
  let changed = true
  while (changed) {
    changed = false
    for (let r = 0; r < cells.length; r++) {
      const run = cells[r]
      let fixed = 0
      let union = 0
      for (const c of run) {
        const m = cand[c]
        if (m === 0) return false
        if (isSingle(m)) {
          if (fixed & m) return false
          fixed |= m
        }
        union |= m
      }
      let allowed = 0
      let required = ALL
      for (const combo of COMBOS[run.length][totals[r]]) {
        if ((combo & fixed) !== fixed || (combo & union) !== combo) continue
        if (run.some((c) => (cand[c] & combo) === 0)) continue
        allowed |= combo
        required &= combo
      }
      if (allowed === 0) return false
      for (const c of run) {
        const m = cand[c]
        const next = isSingle(m) ? m & allowed : m & allowed & ~fixed
        if (next === 0) return false
        if (next !== m) {
          cand[c] = next
          changed = true
        }
      }
      // A digit every remaining set needs, with only one square left to take
      // it, goes there.
      for (const d of digitsIn(required & ~fixed)) {
        let home = -1
        let homes = 0
        for (const c of run) {
          if (cand[c] & bit(d)) {
            home = c
            homes++
          }
        }
        if (homes === 0) return false
        if (homes === 1 && cand[home] !== bit(d)) {
          cand[home] = bit(d)
          changed = true
        }
      }
    }
  }
  return true
}

export interface Count {
  /** Solutions found, never more than the limit asked for. */
  solutions: Value[][]
  /** False when the search budget ran out before the count was settled. */
  complete: boolean
  /** Search steps taken, so a caller can account for the work. */
  steps: number
}

function count(frame: Frame, limit: number, budget: number): Count {
  const n = frame.size * frame.size
  const start = new Uint16Array(n)
  for (const i of frame.whites) start[i] = ALL

  const solutions: Value[][] = []
  let steps = 0
  let complete = true

  const search = (cand: Uint16Array): void => {
    if (++steps > budget) {
      complete = false
      return
    }
    if (!propagate(frame, cand)) return

    let best = -1
    let bestCount = 10
    for (const i of frame.whites) {
      const k = BITS[cand[i]]
      if (k > 1 && k < bestCount) {
        best = i
        bestCount = k
      }
    }
    if (best < 0) {
      solutions.push(
        Array.from(cand, (m, i) => (frame.white[i] ? digitOf(m) : null)),
      )
      return
    }
    for (const d of digitsIn(cand[best])) {
      const next = cand.slice()
      next[best] = bit(d)
      search(next)
      if (solutions.length >= limit || !complete) return
    }
  }

  search(start)
  return { solutions, complete, steps: Math.min(steps, budget) }
}

/** Finds up to `limit` solutions of a board, within `budget` search steps. */
export function solve(board: Board, limit = 2, budget = SEARCH_BUDGET): Count {
  return count(frameOf(board), limit, budget)
}

/** True only when the board is *proven* to have exactly one solution. */
export function hasUniqueSolution(board: Board): boolean {
  const { solutions, complete } = solve(board, 2)
  return complete && solutions.length === 1
}

/**
 * Fills the board by narrowing candidates alone -- every run's digit sets,
 * crossed with its neighbours', round and round -- without ever guessing.
 * This is the "reasoning alone" a player can finish the reference puzzle
 * with; `null` if it runs dry first.
 */
export function solveWithoutGuessing(board: Board): Value[] | null {
  const frame = frameOf(board)
  const cand = new Uint16Array(board.size * board.size)
  for (const i of frame.whites) cand[i] = ALL
  if (!propagate(frame, cand)) return null
  if (frame.whites.some((i) => !isSingle(cand[i]))) return null
  return Array.from(cand, (m, i) => (board.white[i] ? digitOf(m) : null))
}

// --- Solving by reasoning ----------------------------------------------------

/**
 * The deductions an Easy or Medium puzzle promises are enough, as the design
 * doc lists them.
 *
 * - `easy`: a square's digit is what the digit sets of its across run and its
 *   down run have in common, less the digits already placed in either. A run
 *   whose total allows only one set (two squares making 3 are 1 and 2) is the
 *   special case where that is a short list from the start.
 * - `medium`: the same, plus arithmetic on a run where every square but one
 *   is known: the last one is the total less the rest.
 */
export type Reasoning = 'easy' | 'medium'

/**
 * Places every digit `level`'s deductions can reach, and leaves the rest
 * empty. Every step is sound, so the digits it places are the solution's.
 */
export function reason(board: Board, level: Reasoning): Value[] {
  return reasoning(frameOf(board), level).values
}

/**
 * `reason`, plus how much doubt it left: the candidates still open across
 * every square it could not fill. Generation climbs down this, since it
 * moves with every small improvement where a count of squares would not.
 */
function reasoning(
  frame: Frame,
  level: Reasoning,
): { values: Value[]; stuck: number[]; doubt: number } {
  const { cells, totals, across, down, whites } = frame
  const values: Value[] = Array<Value>(frame.size * frame.size).fill(null)
  const fixed = new Uint16Array(cells.length)
  const sums = new Uint8Array(cells.length)
  const empty = Uint8Array.from(cells, (run) => run.length)

  const allowed = (r: number): Mask => {
    if (level === 'medium' && empty[r] === 1) {
      const last = totals[r] - sums[r]
      return last >= 1 && last <= 9 ? bit(last) : 0
    }
    return UNION[cells[r].length][totals[r]]
  }
  const options = (i: number): Mask => {
    const a = across[i]
    const d = down[i]
    return allowed(a) & allowed(d) & ~fixed[a] & ~fixed[d]
  }

  let progress = true
  while (progress) {
    progress = false
    for (const i of whites) {
      if (values[i] !== null) continue
      const m = options(i)
      if (!isSingle(m)) continue
      const digit = digitOf(m)
      values[i] = digit
      for (const r of [across[i], down[i]]) {
        fixed[r] |= m
        sums[r] += digit
        empty[r] -= 1
      }
      progress = true
    }
  }

  const stuck: number[] = []
  let doubt = 0
  for (const i of whites) {
    if (values[i] !== null) continue
    stuck.push(i)
    doubt += Math.max(1, BITS[options(i)])
  }
  return { values, stuck, doubt }
}

/**
 * Fills the board using only `level`'s deductions, or returns `null` if they
 * run dry first. A full grid here is the solution, and is proof that there
 * is only one.
 */
export function solveByReasoning(
  board: Board,
  level: Reasoning,
): Value[] | null {
  const { values, stuck } = reasoning(frameOf(board), level)
  return stuck.length === 0 ? values : null
}

// --- Generation --------------------------------------------------------------

/** Shapes tried per attempt before starting again with a fresh one. */
const SHAPE_TRIES = 200

/**
 * What drawing a shape or a fill costs, in units of `WORK_BUDGET`: roughly
 * how many reasoning checks it takes as long as.
 */
const SHAPE_COST = 50

/** Digit changes tried on one shape before giving up on it. */
const REPAIRS: Readonly<Record<PuzzleDifficulty, number>> = {
  easy: 400,
  medium: 400,
  hard: 50,
}

/**
 * How often a change that leaves more in doubt is kept anyway, so a dead end
 * doesn't trap the search. Hard keeps every change: its measure of doubt
 * (where two solutions differ) is too coarse to climb.
 */
const UPHILL: Readonly<Record<PuzzleDifficulty, number>> = {
  easy: 0.3,
  medium: 0.3,
  hard: 1,
}

/**
 * The most work one puzzle may take, counted as one unit per check plus one
 * per search step, before falling back to a stored puzzle. A few times what
 * the slowest of a few thousand generated puzzles needed.
 */
const WORK_BUDGET = 40000

function randomInt(n: number, rng: Rng): number {
  return Math.min(n - 1, Math.floor(rng() * n))
}

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * A random shape: start with every inner square white, then darken squares in
 * pairs a half-turn apart (the classic look), along with any square that
 * leaves alone in a run, keeping only the changes that leave the white
 * squares joined up and enough of them. Squares are darkened at random down
 * to a target count, then inside any run still too long. Returns `null` when
 * that misses the spec, which the caller retries.
 */
export function randomShape(spec: Spec, rng: Rng): boolean[] | null {
  const { size, whites, maxRun } = spec
  const white = Array.from(
    { length: size * size },
    (_, i) => i >= size && i % size !== 0,
  )
  const mirror = (i: number) =>
    (size - Math.floor(i / size)) * size + (size - (i % size))
  const whiteCount = () => white.filter(Boolean).length
  const target = whites[0] + randomInt(whites[1] - whites[0] + 1, rng)

  const tryDarken = (i: number): boolean => {
    const before = [...white]
    white[i] = false
    white[mirror(i)] = false
    for (;;) {
      const short = runsOf(size, white).find((run) => run.cells.length < 2)
      if (!short) break
      white[short.cells[0]] = false
      white[mirror(short.cells[0])] = false
    }
    const left = white.flatMap((w, k) => (w ? [k] : []))
    const ok = left.length >= whites[0] && connected(size, white, left)
    if (!ok) white.splice(0, white.length, ...before)
    return ok
  }

  for (;;) {
    let pool: number[]
    if (whiteCount() > target) {
      pool = white.flatMap((w, i) => (w ? [i] : []))
    } else {
      const long = runsOf(size, white).filter(
        (run) => run.cells.length > maxRun,
      )
      if (long.length === 0) break
      pool = long.flatMap((run) => run.cells)
    }
    if (!shuffled(pool, rng).some(tryDarken)) return null
  }

  const n = whiteCount()
  if (n < whites[0] || n > whites[1]) return null
  return isValidShape(size, white, maxRun) ? white : null
}

/**
 * Any digits that make a legal grid on `white`: no digit twice in a run.
 * Each run leans towards low or high digits at random, because a run of
 * small digits or of large ones has few digit sets that make its total, which
 * is what makes a puzzle unique.
 */
export function randomFill(
  size: number,
  white: readonly boolean[],
  rng: Rng,
): Value[] | null {
  const frame = frameOf(
    boardOf(
      size,
      white.map((w) => (w ? 1 : null)),
    ),
  )
  const values: Value[] = Array<Value>(size * size).fill(null)
  const used = new Uint16Array(frame.cells.length)
  const lean = frame.cells.map(() => (rng() < 0.5 ? -1 : 1))
  let steps = 0

  const place = (k: number): boolean => {
    if (k === frame.whites.length) return true
    if (++steps > 2000) return false
    const i = frame.whites[k]
    const a = frame.across[i]
    const d = frame.down[i]
    const pull = lean[a] + lean[d]
    const order = DIGITS.map((digit) => ({
      digit,
      key: digit * pull + rng() * 6,
    })).sort((x, y) => y.key - x.key)
    for (const { digit } of order) {
      const m = bit(digit)
      if ((used[a] | used[d]) & m) continue
      values[i] = digit
      used[a] |= m
      used[d] |= m
      if (place(k + 1)) return true
      used[a] &= ~m
      used[d] &= ~m
      values[i] = null
    }
    return false
  }

  return place(0) ? values : null
}

/**
 * How far a candidate puzzle is from good enough, and where the trouble is.
 *
 * Easy and Medium are judged by their reasoning alone -- a grid that reasoning
 * fills is proven unique as well -- and the suspects are the squares it could
 * not reach. Hard is judged by search, and the suspects are the squares where
 * two solutions disagree.
 */
interface Verdict {
  ok: boolean
  suspects: number[]
  /** Lower is closer; 0 when `ok`. */
  distance: number
  /** Units of `WORK_BUDGET` the check cost. */
  cost: number
}

function check(frame: Frame, difficulty: PuzzleDifficulty): Verdict {
  if (difficulty !== 'hard') {
    const { stuck, doubt } = reasoning(frame, difficulty)
    return { ok: stuck.length === 0, suspects: stuck, distance: doubt, cost: 1 }
  }
  const { solutions, complete, steps } = count(frame, 2, SEARCH_BUDGET)
  const cost = 1 + steps
  if (complete && solutions.length === 1) {
    return { ok: true, suspects: [], distance: 0, cost }
  }
  if (solutions.length === 2) {
    const [a, b] = solutions
    const differ = a.flatMap((v, i) => (v !== b[i] ? [i] : []))
    return { ok: false, suspects: differ, distance: differ.length, cost }
  }
  // Out of budget: no idea where the trouble is, and as far off as it gets.
  return { ok: false, suspects: [], distance: Infinity, cost }
}

/** One digit changed, with what it replaced, so it can be undone. */
interface Change {
  square: number
  from: Digit
  to: Digit
}

/**
 * Picks a square -- one of the suspects if any can change, otherwise any --
 * and a new digit for it that keeps both its runs free of repeats. Of the
 * legal digits it prefers the one that leaves its two runs the fewest digit
 * sets, which is what narrows a puzzle towards one solution.
 */
function proposeChange(
  frame: Frame,
  values: readonly Value[],
  suspects: readonly number[],
  rng: Rng,
): Change | null {
  const pools = [suspects, frame.whites]
  for (const pool of pools) {
    if (pool.length === 0) continue
    // A handful of random picks, not a full shuffle: most squares can change.
    for (let tries = 0; tries < 12; tries++) {
      const square = pool[randomInt(pool.length, rng)]
      const a = frame.across[square]
      const d = frame.down[square]
      let taken = 0
      for (const c of frame.cells[a]) taken |= bit(values[c] ?? 0)
      for (const c of frame.cells[d]) taken |= bit(values[c] ?? 0)
      const from = values[square] as Digit
      let to: Digit | null = null
      let best = Infinity
      for (const digit of DIGITS) {
        if (taken & bit(digit)) continue
        const score =
          COMBOS[frame.cells[a].length][frame.totals[a] - from + digit].length +
          COMBOS[frame.cells[d].length][frame.totals[d] - from + digit].length +
          rng() * 2
        if (score < best) {
          best = score
          to = digit
        }
      }
      if (to !== null) return { square, from, to }
    }
  }
  return null
}

function apply(frame: Frame, values: Value[], square: number, digit: Digit) {
  const old = values[square] ?? 0
  values[square] = digit
  frame.totals[frame.across[square]] += digit - old
  frame.totals[frame.down[square]] += digit - old
}

/** Tries once from a fresh shape; `null` if it couldn't be made to work. */
function attempt(
  difficulty: PuzzleDifficulty,
  rng: Rng,
  work: { left: number },
): Puzzle | null {
  const spec = SPECS[difficulty]
  // Every try is charged, so even random numbers that never produce a shape
  // run out of budget rather than spin.
  let white: boolean[] | null = null
  for (let i = 0; i < SHAPE_TRIES && !white && work.left > 0; i++) {
    work.left -= SHAPE_COST
    white = randomShape(spec, rng)
  }
  if (!white) return null

  work.left -= SHAPE_COST
  const values = randomFill(spec.size, white, rng)
  if (!values) return null
  const frame = frameOf(boardOf(spec.size, values))
  let verdict = check(frame, difficulty)
  work.left -= verdict.cost

  for (let i = 0; i < REPAIRS[difficulty] && !verdict.ok; i++) {
    if (work.left <= 0) return null
    const change = proposeChange(frame, values, verdict.suspects, rng)
    if (!change) return null
    apply(frame, values, change.square, change.to)
    const next = check(frame, difficulty)
    work.left -= next.cost
    if (next.distance <= verdict.distance || rng() < UPHILL[difficulty]) {
      verdict = next
    } else {
      apply(frame, values, change.square, change.from)
    }
  }
  if (!verdict.ok) return null
  return { board: boardOf(spec.size, values), solution: values, difficulty }
}

/**
 * A fresh puzzle of `difficulty`, proven to have exactly one solution.
 *
 * Works on a random shape and a random fill, changing one digit at a time
 * where the puzzle is still in doubt until it is good enough. The work is
 * bounded: if it runs out, one of a few stored puzzles is used instead, so
 * the player never waits on an unlucky run of random numbers.
 */
export function generate(
  difficulty: PuzzleDifficulty,
  rng: Rng = Math.random,
): Puzzle {
  const work = { left: WORK_BUDGET }
  while (work.left > 0) {
    const puzzle = attempt(difficulty, rng, work)
    if (puzzle) return puzzle
  }
  const stored = FALLBACKS[difficulty]
  return parsePuzzle(stored[randomInt(stored.length, rng)], difficulty)
}
