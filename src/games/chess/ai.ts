import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  applyMove,
  fileOf,
  inCheck,
  isCapture,
  kingSquare,
  legalMoves,
  noisyMoves,
  other,
  play,
  positionMoves,
  rankOf,
  status,
  type Game,
  type Move,
  type PieceType,
  type Position,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Advanced Tic Tac Toe's, and unlike Tic Tac Toe's: chess cannot be
// searched to the end, so Hard's blurb promises strength, never perfection.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  { id: 'very-easy', label: 'Very Easy', blurb: 'Moves completely at random.' },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Grabs whatever it can capture, without checking the cost.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Looks at your reply to each move. Sees traps one move deep.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks three moves ahead. Strong, but beatable.',
  },
]

/** How deep Hard searches before following captures, and its work cap. */
export const HARD_DEPTH = 3
export const HARD_NODE_BUDGET = 40_000
/** How many captures in a row the search follows past its depth. */
const QUIESCENCE_DEPTH = 6

export const VALUES: Record<PieceType, number> = {
  pawn: 100,
  knight: 320,
  bishop: 330,
  rook: 500,
  queen: 900,
  king: 0,
}

const MATE = 100_000

/**
 * The computer always promotes to a queen. Dropping the other three choices up
 * front means no difficulty can ever pick one, even at random.
 */
function computerMoves(moves: readonly Move[]): Move[] {
  return moves.filter((m) => !m.promotion || m.promotion === 'queen')
}

// ---------------------------------------------------------------------------
// Judging a position. Everything is scored for Light and flipped for Dark.

/** Distance from the centre in king steps: 0 on d4/e4/d5/e5, 3 in a corner. */
function centreDistance(square: number): number {
  const f = fileOf(square)
  const r = rankOf(square)
  return Math.max(f < 4 ? 3 - f : f - 4, r < 4 ? 3 - r : r - 4)
}

/** Ranks advanced from the side's own back row. */
function advance(square: number, side: Side): number {
  return side === 'light' ? rankOf(square) : 7 - rankOf(square)
}

/**
 * Positional terms for one piece, in centipawns. These are the "simple
 * principles" of the design doc: control the centre, get the minor pieces off
 * the back row, keep the king tucked away until the queens are gone.
 */
function placement(
  type: PieceType,
  square: number,
  side: Side,
  endgame: boolean,
): number {
  const centre = 3 - centreDistance(square) // 0 at the rim, 3 in the middle
  const forward = advance(square, side)
  switch (type) {
    case 'pawn': {
      const f = fileOf(square)
      const central = f === 3 || f === 4 ? 1 : 0
      // Pawns gain value as they near promotion, most of all in an endgame.
      return (
        (endgame ? 12 : 5) * Math.max(0, forward - 1) + central * forward * 4
      )
    }
    case 'knight':
      return 10 * centre - (forward === 0 ? 15 : 0)
    case 'bishop':
      return 5 * centre - (forward === 0 ? 15 : 0)
    case 'rook':
      return forward === 6 ? 15 : 0
    case 'queen':
      return 2 * centre
    case 'king':
      if (endgame) return 10 * centre
      // Tucked on the back row, preferably towards a corner.
      return (
        (forward === 0 ? 10 : -20 * forward) +
        (fileOf(square) <= 2 || fileOf(square) >= 6 ? 10 : 0)
      )
  }
}

/**
 * Static score of `position` for `side`, in centipawns. Exported so its terms
 * can be tested directly.
 */
export function evaluate(position: Position, side: Side): number {
  const { board } = position
  const material = { light: 0, dark: 0 }
  let heavy = 0
  for (const piece of board) {
    if (!piece) continue
    material[piece.side] += VALUES[piece.type]
    if (piece.type !== 'pawn') heavy += VALUES[piece.type]
  }
  // Roughly: the queens are off, or little else is left beside them.
  const endgame = heavy <= 1800

  let score = material.light - material.dark
  for (let square = 0; square < 64; square++) {
    const piece = board[square]
    if (!piece) continue
    const value = placement(piece.type, square, piece.side, endgame)
    score += piece.side === 'light' ? value : -value
  }

  // Mop-up: a bare king is mated on the edge, with the other king close by.
  // Without this a few moves of lookahead cannot see how to finish the job,
  // and a won ending drifts into the fifty-move draw.
  for (const winner of ['light', 'dark'] as const) {
    const loser = other(winner)
    if (material[loser] === 0 && material[winner] >= VALUES.rook) {
      const theirs = kingSquare(board, loser)
      const ours = kingSquare(board, winner)
      const apart =
        Math.abs(fileOf(theirs) - fileOf(ours)) +
        Math.abs(rankOf(theirs) - rankOf(ours))
      const bonus = 20 * centreDistance(theirs) + 6 * (14 - apart)
      score += winner === 'light' ? bonus : -bonus
    }
  }

  // `0 - score` rather than `-score`, which turns a level 0 into -0.
  return side === 'light' ? score : 0 - score
}

// ---------------------------------------------------------------------------
// Very Easy and Easy.

function easyMove(moves: readonly Move[], position: Position, rng: Rng): Move {
  const capturedValue = (move: Move) => {
    if (!isCapture(position, move)) return -1
    const victim = position.board[move.to]
    // An empty target square on a capture is en passant: a pawn.
    return victim ? VALUES[victim.type] : VALUES.pawn
  }
  const best = Math.max(...moves.map(capturedValue))
  if (best < 0) return pick(moves, rng)
  return pick(
    moves.filter((m) => capturedValue(m) === best),
    rng,
  )
}

// ---------------------------------------------------------------------------
// Medium: its move, then every reply.

/** How much Medium's judgement wobbles, so it doesn't replay one game. */
const MEDIUM_NOISE = 12

function mediumMove(moves: readonly Move[], position: Position, rng: Rng) {
  const me = position.turn
  let best: Move = moves[0]
  let bestScore = -Infinity
  for (const move of moves) {
    const after = applyMove(position, move)
    const replies = positionMoves(after)
    let score: number
    if (replies.length === 0) {
      score = inCheck(after) ? MATE : 0
    } else {
      score = Infinity
      for (const reply of replies) {
        const next = applyMove(after, reply)
        // Walking into a mate in one is the one-move trap Medium must see.
        // Only a checking reply can be mate, so the expensive test is rare.
        const value =
          inCheck(next) && positionMoves(next).length === 0
            ? -MATE
            : evaluate(next, me)
        if (value < score) score = value
        if (score <= bestScore - MEDIUM_NOISE) break // can't win any more
      }
    }
    score += (rng() * 2 - 1) * MEDIUM_NOISE
    if (score > bestScore) {
      bestScore = score
      best = move
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Hard: a capped alpha-beta search.

export interface SearchResult {
  move: Move
  score: number
  /** The deepest iteration that finished inside the budget. */
  depth: number
  nodes: number
}

interface Budget {
  nodes: number
  limit: number
}

class BudgetExhausted extends Error {}

/** Captures first, most valuable victim by least valuable attacker. */
function orderMoves(position: Position, moves: Move[], first?: Move): Move[] {
  const key = (move: Move) => {
    if (first && move.from === first.from && move.to === first.to) {
      return 1_000_000
    }
    let score = 0
    if (move.promotion) score += VALUES[move.promotion] * 10
    if (isCapture(position, move)) {
      const victim = position.board[move.to]
      const attacker = position.board[move.from]!
      score +=
        10 * (victim ? VALUES[victim.type] : VALUES.pawn) -
        VALUES[attacker.type] / 10 +
        1000
    }
    return score
  }
  // Array.prototype.sort is stable, so equal moves keep generation order and
  // the search stays deterministic.
  return moves
    .map((move) => ({ move, key: key(move) }))
    .sort((a, b) => b.key - a.key)
    .map((m) => m.move)
}

function tick(budget: Budget) {
  if (++budget.nodes > budget.limit) throw new BudgetExhausted()
}

/** Follows captures until the position is quiet, so no exchange is cut short. */
function quiesce(
  position: Position,
  alpha: number,
  beta: number,
  depth: number,
  budget: Budget,
): number {
  tick(budget)
  const standPat = evaluate(position, position.turn)
  if (depth === 0 || standPat >= beta) return standPat
  if (standPat > alpha) alpha = standPat

  const moves = orderMoves(position, computerMoves(noisyMoves(position)))
  for (const move of moves) {
    const score = -quiesce(
      applyMove(position, move),
      -beta,
      -alpha,
      depth - 1,
      budget,
    )
    if (score >= beta) return score
    if (score > alpha) alpha = score
  }
  return alpha
}

function negamax(
  position: Position,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  budget: Budget,
): number {
  tick(budget)
  const moves = computerMoves(positionMoves(position))
  if (moves.length === 0) {
    // Sooner mates score higher, so Hard takes the quickest one it sees.
    return inCheck(position) ? ply - MATE : 0
  }
  if (depth === 0)
    return quiesce(position, alpha, beta, QUIESCENCE_DEPTH, budget)

  let best = -Infinity
  for (const move of orderMoves(position, moves)) {
    const score = -negamax(
      applyMove(position, move),
      depth - 1,
      ply + 1,
      -beta,
      -alpha,
      budget,
    )
    if (score > best) best = score
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

/**
 * Iteratively deepened alpha-beta, capped by a count of positions examined
 * rather than by a clock — the same reasoning as Advanced Tic Tac Toe's: a
 * node budget gives the same move on every machine, so Hard is deterministic
 * and its tests are not flaky. If the budget runs out mid-iteration, that
 * iteration is abandoned and the last completed one's move stands.
 *
 * The root is the one place the game's history is consulted: a move that
 * would end the game at once by repetition, the fifty-move rule or too little
 * material scores as a draw rather than by material, so Hard neither throws
 * away a win by repeating nor misses a draw that would save a lost game.
 */
export function search(
  game: Game,
  opts: { depth?: number; nodeBudget?: number } = {},
): SearchResult {
  const maxDepth = opts.depth ?? HARD_DEPTH
  const budget: Budget = {
    nodes: 0,
    limit: opts.nodeBudget ?? HARD_NODE_BUDGET,
  }
  const position = game.position

  const rootMoves = orderMoves(position, computerMoves(legalMoves(game)))
  const drawn = new Set<Move>()
  for (const move of rootMoves) {
    const result = status(play(game, move))
    if (result.kind === 'checkmate') {
      return { move, score: MATE - 1, depth: 1, nodes: budget.nodes }
    }
    if (result.kind === 'draw') drawn.add(move)
  }

  let best: SearchResult = { move: rootMoves[0], score: 0, depth: 0, nodes: 0 }
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      let alpha = -Infinity
      let bestMove = rootMoves[0]
      for (const move of orderMoves(position, rootMoves, best.move)) {
        const score = drawn.has(move)
          ? 0
          : -negamax(
              applyMove(position, move),
              depth - 1,
              1,
              -Infinity,
              -alpha,
              budget,
            )
        if (score > alpha) {
          alpha = score
          bestMove = move
        }
      }
      best = { move: bestMove, score: alpha, depth, nodes: budget.nodes }
    } catch (error) {
      if (error instanceof BudgetExhausted) break
      throw error
    }
  }
  return { ...best, nodes: budget.nodes }
}

/**
 * Picks the next move for the side to move at the given difficulty. Callers
 * must check the game is still in progress first — a finished game has no
 * move. Hard ignores `rng`: it is deterministic by design.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Move {
  const moves = computerMoves(legalMoves(game))
  switch (difficulty) {
    case 'very-easy':
      return pick(moves, rng)
    case 'easy':
      return easyMove(moves, game.position, rng)
    case 'medium':
      return mediumMove(moves, game.position, rng)
    case 'hard':
      return search(game).move
  }
}
