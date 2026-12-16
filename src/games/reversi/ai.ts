import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  CORNERS,
  flipsFor,
  legalMoves,
  legalSquares,
  other,
  placeDisc,
  SIZE,
  SQUARES,
  type Cell,
  type Game,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Advanced Tic Tac Toe's and Chess's, and unlike Tic Tac Toe's: Reversi
// on eight by eight cannot be searched to the end here, so Hard's blurb
// promises a perfect finish and a strong game, never perfect play.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  { id: 'very-easy', label: 'Very Easy', blurb: 'Moves completely at random.' },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Flips as many discs as it can, without thinking ahead.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Takes corners and avoids the squares beside them.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Looks several moves ahead and plays the last ten perfectly. Strong, but beatable.',
  },
]

/** Hard stops estimating and works the game out once this few are empty. */
export const ENDGAME_EMPTIES = 10
/** The deepest Hard's middle-game search goes, and its work cap. */
export const HARD_MAX_DEPTH = 8
export const HARD_NODE_BUDGET = 60_000
/**
 * The cap on the exact finish. Ten empty squares is far inside it in practice
 * (tests check), so the cap only exists so a move can never hang the page.
 */
export const ENDGAME_NODE_BUDGET = 2_000_000

/**
 * What each square is worth to whoever holds it: corners can never be flipped
 * back, edges are hard to, and the squares touching an empty corner hand it to
 * the opponent. Symmetric, so it reads the same from every side.
 */
// prettier-ignore
const WEIGHTS: readonly number[] = [
  100, -20, 10,  5,  5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
   10,  -2,  1,  1,  1,  1,  -2,  10,
    5,  -2,  1,  0,  0,  1,  -2,   5,
    5,  -2,  1,  0,  0,  1,  -2,   5,
   10,  -2,  1,  1,  1,  1,  -2,  10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10,  5,  5, 10, -20, 100,
]

/** The three squares touching each corner, which are only bad while it's empty. */
const CORNER_NEIGHBOURS: ReadonlyMap<number, readonly number[]> = new Map(
  CORNERS.map((corner) => {
    const r = Math.floor(corner / SIZE)
    const c = corner % SIZE
    const dr = r === 0 ? 1 : -1
    const dc = c === 0 ? 1 : -1
    return [
      corner,
      [(r + dr) * SIZE + c, r * SIZE + c + dc, (r + dr) * SIZE + c + dc],
    ]
  }),
)

/** The weight table, with the squares next to an occupied corner forgiven. */
function weightsFor(board: ArrayLike<unknown>): number[] {
  const weights = [...WEIGHTS]
  for (const [corner, neighbours] of CORNER_NEIGHBOURS) {
    if (board[corner] === null || board[corner] === 0) continue
    for (const square of neighbours) weights[square] = 5
  }
  return weights
}

/** Weighted squares held by `side` minus those held by its opponent. */
export function positionalScore(board: readonly Cell[], side: Side): number {
  const weights = weightsFor(board)
  let score = 0
  for (let square = 0; square < SQUARES; square++) {
    const cell = board[square]
    if (cell === side) score += weights[square]
    else if (cell !== null) score -= weights[square]
  }
  return score
}

// ---------------------------------------------------------------------------
// Very Easy, Easy and Medium work on the rules module's immutable boards:
// they look at most one reply ahead, so speed is no concern.

/** Easy: the move that flips the most discs now, ties broken at random. */
function greedyMove(game: Game, rng: Rng): number {
  const moves = legalMoves(game)
  let best: number[] = []
  let most = -1
  for (const square of moves) {
    const flipped = flipsFor(game.board, square, game.turn).length
    if (flipped > most) {
      most = flipped
      best = [square]
    } else if (flipped === most) {
      best.push(square)
    }
  }
  return pick(best, rng)
}

/** How much random wobble Medium adds to each move's score. */
const MEDIUM_NOISE = 4

/**
 * Medium: a corner whenever one is legal; otherwise the move whose position,
 * after the opponent's best reply by the same measure, leaves it the most
 * weighted squares. A little noise keeps its games from repeating.
 */
function mediumMove(game: Game, rng: Rng): number {
  const side = game.turn
  const moves = legalMoves(game)
  const corners = moves.filter((square) => CORNERS.includes(square))
  if (corners.length > 0) return pick(corners, rng)

  let best = moves[0]
  let bestScore = -Infinity
  for (const square of moves) {
    const after = placeDisc(game.board, square, side)!
    const replies = legalSquares(after, other(side))
    let score: number
    if (replies.length === 0) {
      score = positionalScore(after, side)
    } else {
      // The opponent replies with whatever is best for it, which is worst
      // for us.
      score = Infinity
      for (const reply of replies) {
        const answered = placeDisc(after, reply, other(side))!
        score = Math.min(score, positionalScore(answered, side))
      }
    }
    score += rng() * MEDIUM_NOISE
    if (score > bestScore) {
      bestScore = score
      best = square
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Hard searches deep, so it works on a mutable grid -- 1 for Dark, -1 for
// Light, 0 empty -- flipping discs in place and flipping them back on the way
// out, rather than copying a board at every node.

type Grid = Int8Array

const DARK = 1
const LIGHT = -1

function colourOf(side: Side): number {
  return side === 'dark' ? DARK : LIGHT
}

/** For each square, the squares along each of the eight directions from it. */
const RAYS: readonly (readonly number[])[][] = Array.from(
  { length: SQUARES },
  (_, square) => {
    const rays: number[][] = []
    for (const dr of [-1, 0, 1]) {
      for (const dc of [-1, 0, 1]) {
        if (dr === 0 && dc === 0) continue
        const ray: number[] = []
        let r = Math.floor(square / SIZE) + dr
        let c = (square % SIZE) + dc
        while (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
          ray.push(r * SIZE + c)
          r += dr
          c += dc
        }
        if (ray.length >= 2) rays.push(ray)
      }
    }
    return rays
  },
)

function toGrid(board: readonly Cell[]): Grid {
  const grid = new Int8Array(SQUARES)
  board.forEach((cell, square) => {
    grid[square] = cell === null ? 0 : colourOf(cell)
  })
  return grid
}

function canPlay(grid: Grid, square: number, colour: number): boolean {
  if (grid[square] !== 0) return false
  for (const ray of RAYS[square]) {
    if (grid[ray[0]] !== -colour) continue
    for (let i = 1; i < ray.length; i++) {
      const here = grid[ray[i]]
      if (here === colour) return true
      if (here === 0) break
    }
  }
  return false
}

/**
 * Plays `colour` on `square` in place, pushing each flipped square onto
 * `flipped`. Returns how many flipped; 0 means illegal and nothing changed.
 */
function doMove(
  grid: Grid,
  square: number,
  colour: number,
  flipped: number[],
): number {
  const start = flipped.length
  for (const ray of RAYS[square]) {
    if (grid[ray[0]] !== -colour) continue
    for (let i = 1; i < ray.length; i++) {
      const here = grid[ray[i]]
      if (here === colour) {
        for (let j = 0; j < i; j++) {
          grid[ray[j]] = colour
          flipped.push(ray[j])
        }
        break
      }
      if (here === 0) break
    }
  }
  const count = flipped.length - start
  if (count > 0) grid[square] = colour
  return count
}

function undoMove(
  grid: Grid,
  square: number,
  colour: number,
  flipped: number[],
  count: number,
) {
  grid[square] = 0
  for (let i = 0; i < count; i++) grid[flipped.pop()!] = -colour
}

/** Square order for move generation: best-weighted first, which prunes more. */
const ORDER: readonly number[] = Array.from(
  { length: SQUARES },
  (_, i) => i,
).sort((a, b) => WEIGHTS[b] - WEIGHTS[a])

function movesOf(grid: Grid, colour: number): number[] {
  const moves: number[] = []
  for (const square of ORDER) {
    if (canPlay(grid, square, colour)) moves.push(square)
  }
  return moves
}

function discDiff(grid: Grid, colour: number): number {
  let diff = 0
  for (let square = 0; square < SQUARES; square++) diff += grid[square]
  return diff * colour
}

const WIN = 100_000

class BudgetExhausted extends Error {}

interface Budget {
  nodes: number
  limit: number
}

function tick(budget: Budget) {
  if (++budget.nodes > budget.limit) throw new BudgetExhausted()
}

/** A finished game: decisive by far more than any estimate can reach. */
function finalScore(grid: Grid, colour: number): number {
  const diff = discDiff(grid, colour)
  return diff > 0 ? WIN + diff : diff < 0 ? -WIN + diff : 0
}

/**
 * Hard's estimate of a position for `colour`: weighted squares, plus the
 * choice of moves it has over its opponent's.
 */
function evaluate(grid: Grid, colour: number): number {
  const weights = weightsFor(grid)
  let score = 0
  for (let square = 0; square < SQUARES; square++) {
    score += weights[square] * grid[square]
  }
  score *= colour
  const mine = movesOf(grid, colour).length
  const theirs = movesOf(grid, -colour).length
  return score + 8 * (mine - theirs)
}

function negamax(
  grid: Grid,
  colour: number,
  depth: number,
  alpha: number,
  beta: number,
  budget: Budget,
): number {
  tick(budget)
  const moves = movesOf(grid, colour)
  if (moves.length === 0) {
    if (movesOf(grid, -colour).length === 0) return finalScore(grid, colour)
    // A pass costs no depth: the same plies still get looked at.
    return -negamax(grid, -colour, depth, -beta, -alpha, budget)
  }
  if (depth === 0) return evaluate(grid, colour)

  const flipped: number[] = []
  let best = -Infinity
  for (const square of moves) {
    const count = doMove(grid, square, colour, flipped)
    const score = -negamax(grid, -colour, depth - 1, -beta, -alpha, budget)
    undoMove(grid, square, colour, flipped, count)
    if (score > best) best = score
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/** The exact final disc difference for `colour`, with best play from here. */
function solve(
  grid: Grid,
  colour: number,
  alpha: number,
  beta: number,
  budget: Budget,
): number {
  tick(budget)
  const moves = movesOf(grid, colour)
  if (moves.length === 0) {
    if (movesOf(grid, -colour).length === 0) return discDiff(grid, colour)
    return -solve(grid, -colour, -beta, -alpha, budget)
  }
  const flipped: number[] = []
  let best = -Infinity
  for (const square of moves) {
    const count = doMove(grid, square, colour, flipped)
    const score = -solve(grid, -colour, -beta, -alpha, budget)
    undoMove(grid, square, colour, flipped, count)
    if (score > best) best = score
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

export interface SearchResult {
  move: number
  score: number
  /** The deepest middle-game iteration that finished, or `null` if solved. */
  depth: number | null
  nodes: number
  /** True when the score is the exact final disc difference. */
  exact: boolean
}

/** Root candidates in a random order, so equal moves vary between games. */
function rootMoves(game: Game, rng: Rng): number[] {
  const moves = legalMoves(game)
  for (let i = moves.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[moves[i], moves[j]] = [moves[j], moves[i]]
  }
  // A stable sort, so squares of equal weight keep their shuffled order.
  return moves.sort((a, b) => WEIGHTS[b] - WEIGHTS[a])
}

/**
 * Works the game out exactly from `game`, which should have few empty
 * squares. Returns `null` if the budget ran out first.
 */
export function solveExact(
  game: Game,
  rng: Rng = Math.random,
  limit = ENDGAME_NODE_BUDGET,
): SearchResult | null {
  const grid = toGrid(game.board)
  const colour = colourOf(game.turn)
  const budget: Budget = { nodes: 0, limit }
  const flipped: number[] = []
  let move = -1
  let alpha = -Infinity
  try {
    for (const square of rootMoves(game, rng)) {
      const count = doMove(grid, square, colour, flipped)
      // A full window per root move would be wasteful; anything that can't
      // beat the best so far only has to prove that much.
      const score = -solve(grid, -colour, -Infinity, -alpha, budget)
      undoMove(grid, square, colour, flipped, count)
      if (score > alpha) {
        alpha = score
        move = square
      }
    }
  } catch (error) {
    if (error instanceof BudgetExhausted) return null
    throw error
  }
  return { move, score: alpha, depth: null, nodes: budget.nodes, exact: true }
}

/**
 * Hard's middle game: iterative deepening, keeping the best move of the
 * deepest search that finished inside the node budget.
 */
export function search(
  game: Game,
  rng: Rng = Math.random,
  limit = HARD_NODE_BUDGET,
  maxDepth = HARD_MAX_DEPTH,
): SearchResult {
  const grid = toGrid(game.board)
  const colour = colourOf(game.turn)
  const budget: Budget = { nodes: 0, limit }
  let order = rootMoves(game, rng)
  let result: SearchResult = {
    move: order[0],
    score: 0,
    depth: 0,
    nodes: 0,
    exact: false,
  }

  for (let depth = 1; depth <= maxDepth; depth++) {
    const flipped: number[] = []
    let alpha = -Infinity
    let best = order[0]
    try {
      for (const square of order) {
        const count = doMove(grid, square, colour, flipped)
        const score = -negamax(
          grid,
          -colour,
          depth - 1,
          -Infinity,
          -alpha,
          budget,
        )
        undoMove(grid, square, colour, flipped, count)
        if (score > alpha) {
          alpha = score
          best = square
        }
      }
    } catch (error) {
      if (error instanceof BudgetExhausted) break
      throw error
    }
    result = {
      move: best,
      score: alpha,
      depth,
      nodes: budget.nodes,
      exact: false,
    }
    // Search the best move first next time round: it prunes the most.
    order = [best, ...order.filter((square) => square !== best)]
    // A forced result needs no deeper look.
    if (Math.abs(alpha) >= WIN) break
  }
  result.nodes = budget.nodes
  return result
}

function emptyCount(board: readonly Cell[]): number {
  return board.reduce((n, cell) => (cell === null ? n + 1 : n), 0)
}

/** Hard: exact once the end is near enough, a bounded search before that. */
function hardMove(game: Game, rng: Rng): number {
  if (emptyCount(game.board) <= ENDGAME_EMPTIES) {
    const solved = solveExact(game, rng)
    if (solved) return solved.move
  }
  return search(game, rng).move
}

/**
 * The computer's move for the side to move in `game`, at `difficulty`. The
 * game must be in progress: the side to move always has a legal move, since
 * passes happen inside `play`.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  const moves = legalMoves(game)
  if (moves.length === 0) throw new Error('No legal move: the game is over')
  if (moves.length === 1) return moves[0]
  switch (difficulty) {
    case 'very-easy':
      return pick(moves, rng)
    case 'easy':
      return greedyMove(game, rng)
    case 'medium':
      return mediumMove(game, rng)
    case 'hard':
      return hardMove(game, rng)
  }
}
