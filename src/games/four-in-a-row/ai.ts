import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  CELL_COUNT,
  CENTRE_ORDER,
  COLUMNS,
  DIRECTIONS,
  ROWS,
  WIN_LENGTH,
  discCount,
  legalColumns,
  type Game,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Advanced Tic Tac Toe's and unlike Tic Tac Toe's: this game is too big
// to search to the end in the time a move should take, so Hard must not
// promise perfection.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Drops into a random column.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Takes a win and blocks yours, otherwise drops at random.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Plays the centre and never sets up your win, but misses traps.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks several moves ahead. Strong, but not unbeatable.',
  },
]

/**
 * Hard's cap on positions visited per move. A node count rather than a clock,
 * so the same position yields the same move on CI and on a laptop. Sized to
 * reach eight to ten moves deep in roughly a quarter of a second, which the
 * component overlaps with its reply pause so the whole reply stays near the
 * half-second the doc allows.
 */
export const HARD_NODE_BUDGET = 80_000

const WIN_SCORE = 100_000

// --- A mutable board for the search ----------------------------------------
//
// `Game` is immutable, which is right for the UI and wrong for a search that
// visits a hundred thousand positions: copying 42 cells per node would be most
// of the cost. The search works on one typed array, dropping and lifting discs
// in place, with sides coded as 1 and 2 and 0 for an empty space.

type Code = 1 | 2

interface Work {
  cells: Int8Array
  heights: Int8Array
}

function codeOf(side: Side): Code {
  return side === 'solid' ? 1 : 2
}

function flip(code: Code): Code {
  return code === 1 ? 2 : 1
}

function workOf(game: Game): Work {
  const cells = new Int8Array(CELL_COUNT)
  game.cells.forEach((cell, i) => {
    if (cell) cells[i] = codeOf(cell)
  })
  return { cells, heights: Int8Array.from(game.heights) }
}

/** Steps taken from (column, row) along (dc, dr) while the discs are `code`'s. */
function runLength(
  w: Work,
  column: number,
  row: number,
  dc: number,
  dr: number,
  code: Code,
): number {
  let k = 0
  let c = column + dc
  let r = row + dr
  while (
    c >= 0 &&
    c < COLUMNS &&
    r >= 0 &&
    r < ROWS &&
    w.cells[c * ROWS + r] === code
  ) {
    k++
    c += dc
    r += dr
  }
  return k
}

/**
 * Would a `code` disc at (column, row) complete four? Called at every node of
 * the search, so it is written out without the allocations a `for...of` over
 * the directions would make.
 */
function completesAt(w: Work, column: number, row: number, code: Code) {
  const need = WIN_LENGTH - 1
  return (
    runLength(w, column, row, 0, -1, code) >= need ||
    runLength(w, column, row, 1, 0, code) +
      runLength(w, column, row, -1, 0, code) >=
      need ||
    runLength(w, column, row, 1, 1, code) +
      runLength(w, column, row, -1, -1, code) >=
      need ||
    runLength(w, column, row, 1, -1, code) +
      runLength(w, column, row, -1, 1, code) >=
      need
  )
}

/** Would dropping `code` into `column` win on the spot? */
function winsIn(w: Work, column: number, code: Code): boolean {
  const row = w.heights[column]
  return row < ROWS && completesAt(w, column, row, code)
}

/**
 * Would dropping `code` into `column` hand the opponent the space on top of
 * it — a space where they would then complete four?
 */
function givesAwaySpaceAbove(w: Work, column: number, code: Code): boolean {
  const row = w.heights[column]
  if (row + 1 >= ROWS) return false
  w.cells[column * ROWS + row] = code
  const bad = completesAt(w, column, row + 1, flip(code))
  w.cells[column * ROWS + row] = 0
  return bad
}

function place(w: Work, column: number, code: Code) {
  w.cells[column * ROWS + w.heights[column]] = code
  w.heights[column]++
}

function lift(w: Work, column: number) {
  w.heights[column]--
  w.cells[column * ROWS + w.heights[column]] = 0
}

// --- Easy and Medium --------------------------------------------------------

function winningColumns(game: Game, side: Side): number[] {
  const w = workOf(game)
  return legalColumns(game).filter((c) => winsIn(w, c, codeOf(side)))
}

/** Win if possible, otherwise block, otherwise `null`. Easy and Medium share it. */
function winOrBlock(game: Game, side: Side, rng: Rng): number | null {
  const wins = winningColumns(game, side)
  if (wins.length > 0) return pick(wins, rng)
  const blocks = winningColumns(game, side === 'solid' ? 'ring' : 'solid')
  if (blocks.length > 0) return pick(blocks, rng)
  return null
}

function easyMove(game: Game, side: Side, rng: Rng): number {
  return winOrBlock(game, side, rng) ?? pick(legalColumns(game), rng)
}

/** How far a column is from the centre one. */
function offCentre(column: number): number {
  return Math.abs(column - 3)
}

function mediumMove(game: Game, side: Side, rng: Rng): number {
  const forced = winOrBlock(game, side, rng)
  if (forced !== null) return forced

  const w = workOf(game)
  const moves = legalColumns(game)
  const safe = moves.filter((c) => !givesAwaySpaceAbove(w, c, codeOf(side)))
  // If every column gives something away, it has to give something away.
  const pool = safe.length > 0 ? safe : moves
  const nearest = Math.min(...pool.map(offCentre))
  return pick(
    pool.filter((c) => offCentre(c) === nearest),
    rng,
  )
}

// --- Hard -------------------------------------------------------------------

/**
 * Every run of four spaces on the board, the unit `evaluate` scores, flattened
 * into one typed array of cell indices, four per window.
 */
const WINDOWS: Int32Array = (() => {
  const out: number[][] = []
  for (let c = 0; c < COLUMNS; c++) {
    for (let r = 0; r < ROWS; r++) {
      for (const [dc, dr] of DIRECTIONS) {
        const window: number[] = []
        for (let k = 0; k < WIN_LENGTH; k++) {
          const cc = c + dc * k
          const rr = r + dr * k
          if (cc < 0 || cc >= COLUMNS || rr < 0 || rr >= ROWS) break
          window.push(cc * ROWS + rr)
        }
        if (window.length === WIN_LENGTH) out.push(window)
      }
    }
  }
  return Int32Array.from(out.flat())
})()

/**
 * Hard's judgement of a position that has no win in it yet, from `code`'s
 * point of view: open lines of two and three for each side, and the centre
 * column. A three of the opponent's weighs slightly more than one's own, so
 * when in doubt it defends.
 */
function evaluate(w: Work, code: Code): number {
  let score = 0
  const centre = 3 * ROWS
  for (let r = 0; r < ROWS; r++) {
    const cell = w.cells[centre + r]
    if (cell === code) score += 3
    else if (cell !== 0) score -= 3
  }
  for (let start = 0; start < WINDOWS.length; start += WIN_LENGTH) {
    let mine = 0
    let theirs = 0
    for (let k = start; k < start + WIN_LENGTH; k++) {
      const cell = w.cells[WINDOWS[k]]
      if (cell === code) mine++
      else if (cell !== 0) theirs++
    }
    if (theirs === 0) score += mine === 3 ? 6 : mine === 2 ? 2 : 0
    else if (mine === 0) score -= theirs === 3 ? 7 : theirs === 2 ? 2 : 0
  }
  return score
}

interface Budget {
  nodes: number
  limit: number
}

/**
 * Thrown from deep inside the search when the budget runs out. The discs
 * placed on the way down are never lifted, which is fine: the working board
 * belongs to one call of `search` and is thrown away with it.
 */
class BudgetExhausted extends Error {}

function negamax(
  w: Work,
  code: Code,
  depth: number,
  alpha: number,
  beta: number,
  filled: number,
  budget: Budget,
): number {
  if (++budget.nodes > budget.limit) throw new BudgetExhausted()
  if (filled === CELL_COUNT) return 0
  if (depth === 0) return evaluate(w, code)

  // A win in one ends the line of play outright. Sooner is better, so the
  // score shrinks with every disc on the board.
  for (let i = 0; i < COLUMNS; i++) {
    if (winsIn(w, CENTRE_ORDER[i], code)) return WIN_SCORE - filled
  }

  let best = -Infinity
  for (let i = 0; i < COLUMNS; i++) {
    const c = CENTRE_ORDER[i]
    if (w.heights[c] >= ROWS) continue
    place(w, c, code)
    const value = -negamax(
      w,
      flip(code),
      depth - 1,
      -beta,
      -alpha,
      filled + 1,
      budget,
    )
    lift(w, c)
    if (value > best) best = value
    if (value > alpha) alpha = value
    if (alpha >= beta) break
  }
  return best
}

export interface SearchResult {
  column: number
  score: number
  /** The deepest search that finished; 0 for a win in one. */
  depth: number
  nodes: number
}

/**
 * Iteratively deepened alpha-beta from the centre outwards, bounded by a node
 * budget. When the budget runs out mid-iteration that iteration is abandoned
 * and the best move of the last finished depth stands, so the reply is always
 * from a complete search, just a shallower one.
 *
 * Deterministic: ties go to a column that blocks an opponent's win in one,
 * then to the more central column, as the search order already has it.
 * Randomising them would need exact scores for every root move, which
 * alpha-beta deliberately doesn't compute.
 */
export function search(
  game: Game,
  side: Side,
  opts: { nodeBudget?: number } = {},
): SearchResult {
  const w = workOf(game)
  const code = codeOf(side)
  const open = CENTRE_ORDER.filter((c) => w.heights[c] < ROWS)
  const filled = discCount(game)

  for (const c of open) {
    if (winsIn(w, c, code)) {
      return { column: c, score: WIN_SCORE, depth: 0, nodes: 0 }
    }
  }

  // Columns that stop an opponent's win in one go first. The search would
  // find them anyway when blocking helps; this is for when it doesn't -- a
  // second threat stacked on top, say -- and every move loses equally fast.
  // Ties go to the first move, so Hard still blocks instead of appearing to
  // give up and drop in the centre.
  const blocks = open.filter((c) => winsIn(w, c, flip(code)))
  const moves = [...blocks, ...open.filter((c) => !blocks.includes(c))]

  const budget: Budget = {
    nodes: 0,
    limit: opts.nodeBudget ?? HARD_NODE_BUDGET,
  }
  let result: SearchResult = { column: moves[0], score: 0, depth: 0, nodes: 0 }

  for (let depth = 1; depth <= CELL_COUNT - filled; depth++) {
    try {
      let best = -Infinity
      let bestMove = moves[0]
      for (const c of moves) {
        place(w, c, code)
        const value = -negamax(
          w,
          flip(code),
          depth - 1,
          -Infinity,
          -best,
          filled + 1,
          budget,
        )
        lift(w, c)
        if (value > best) {
          best = value
          bestMove = c
        }
      }
      result = { column: bestMove, score: best, depth, nodes: budget.nodes }
      // A forced result either way won't change with more depth.
      if (Math.abs(best) > WIN_SCORE / 2) break
    } catch (error) {
      if (error instanceof BudgetExhausted) break
      throw error
    }
  }

  return { ...result, nodes: budget.nodes }
}

/**
 * Picks the column for `side` to drop in at the given difficulty. Callers
 * must check the game is still in progress first — a finished game has no
 * move.
 */
export function chooseMove(
  game: Game,
  side: Side,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  switch (difficulty) {
    case 'very-easy':
      return pick(legalColumns(game), rng)
    case 'easy':
      return easyMove(game, side, rng)
    case 'medium':
      return mediumMove(game, side, rng)
    case 'hard':
      return search(game, side).column
  }
}
