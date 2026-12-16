import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  applyMove,
  boardMoves,
  columnOf,
  inCheck,
  legalMoves,
  other,
  play,
  POINTS,
  positionKey,
  pseudoLegalMoves,
  rowOf,
  type Game,
  type Move,
  type PieceType,
  type Point,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Chess and Advanced Tic Tac Toe, and unlike Tic Tac Toe: Xiangqi cannot
// be searched to the end, so Hard's blurb must not promise perfection.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  { id: 'very-easy', label: 'Very Easy', blurb: 'Moves completely at random.' },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Grabs the biggest capture it sees, guarded or not.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Weighs your reply before it moves, and spots a mate in one.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks three moves ahead. Strong, but not unbeatable.',
  },
]

/** The depths each searching level reaches, and the caps that bound them. */
export const MEDIUM_DEPTH = 2
export const MEDIUM_NODE_BUDGET = 40_000
export const HARD_DEPTH = 3
export const HARD_NODE_BUDGET = 60_000
/** Extra plies of captures Hard keeps following once its depth runs out. */
const HARD_QUIESCENCE = 4

export const VALUES: Record<PieceType, number> = {
  general: 0,
  chariot: 900,
  cannon: 450,
  horse: 400,
  elephant: 200,
  advisor: 200,
  soldier: 100,
}

const MATE = 100_000

/** Random spread added to each root move, so equal moves vary game to game. */
const MEDIUM_JITTER = 20
const HARD_JITTER = 6
/** How much a move loses for returning to a position already seen. */
const REPEAT_PENALTY = 60

/**
 * Material plus the doc's two simple principles: a soldier across the river
 * is worth more (most of all just across, less on the far row where it can
 * only shuffle sideways), and horses and cannons prefer the middle files.
 * Scored from `side`'s point of view.
 */
export function evaluate(board: readonly Point[], side: Side): number {
  let score = 0
  for (let point = 0; point < POINTS; point++) {
    const piece = board[point]
    if (!piece) continue
    let value = VALUES[piece.type]
    if (piece.type === 'soldier') {
      const row = rowOf(point)
      const advance = piece.side === 'red' ? row : 9 - row
      if (advance >= 5) value += advance === 9 ? 40 : 80 + (advance - 5) * 10
    } else if (piece.type === 'horse' || piece.type === 'cannon') {
      value += 12 - Math.abs(columnOf(point) - 4) * 3
    }
    score += piece.side === side ? value : -value
  }
  return score
}

/** What `move` would capture, worth -1 when it captures nothing. */
function victimValue(board: readonly Point[], move: Move): number {
  const target = board[move.to]
  return target ? VALUES[target.type] : -1
}

/** Most valuable captures first, which is what makes alpha-beta prune. */
function byVictim(board: readonly Point[], moves: Move[]): Move[] {
  return moves
    .map((move) => ({ move, value: victimValue(board, move) }))
    .sort((a, b) => b.value - a.value)
    .map((entry) => entry.move)
}

interface Budget {
  nodes: number
  max: number
  /** Capture plies quiescence may add, from the ply the depth ran out at. */
  quiescence: number
}

/** Thrown to unwind a search that has used up its node budget. */
class OutOfBudget extends Error {}

function tick(budget: Budget) {
  budget.nodes += 1
  if (budget.nodes > budget.max) throw new OutOfBudget()
}

/** Follows captures until the position is quiet, so exchanges are counted whole. */
function quiesce(
  board: readonly Point[],
  side: Side,
  alpha: number,
  beta: number,
  budget: Budget,
  extra: number,
): number {
  tick(budget)
  let best = evaluate(board, side)
  if (extra >= budget.quiescence || best >= beta) return best
  if (best > alpha) alpha = best
  for (const move of byVictim(board, pseudoLegalMoves(board, side, true))) {
    const next = applyMove(board, move)
    if (inCheck(next, side)) continue
    const score = -quiesce(next, other(side), -beta, -alpha, budget, extra + 1)
    if (score > best) best = score
    if (score > alpha) alpha = score
    if (alpha >= beta) break
  }
  return best
}

/** Negamax with alpha-beta. A side with no legal move has lost, check or not. */
function negamax(
  board: readonly Point[],
  side: Side,
  depth: number,
  alpha: number,
  beta: number,
  budget: Budget,
  ply: number,
): number {
  tick(budget)
  const moves = boardMoves(board, side)
  // Sooner losses score worse, so the winner takes the quickest mate.
  if (moves.length === 0) return -MATE + ply
  if (depth <= 0) return quiesce(board, side, alpha, beta, budget, 0)
  let best = -Infinity
  for (const move of byVictim(board, moves)) {
    const score = -negamax(
      applyMove(board, move),
      other(side),
      depth - 1,
      -beta,
      -alpha,
      budget,
      ply + 1,
    )
    if (score > best) best = score
    if (score > alpha) alpha = score
    if (alpha >= beta) break
  }
  return best
}

export interface SearchResult {
  move: Move
  score: number
  /** The deepest iteration that finished inside the budget. */
  depth: number
  nodes: number
}

export interface SearchOptions {
  depth: number
  budget: number
  quiescence: number
  jitter: number
}

/**
 * How the game's own history changes a root move's worth: a move into a
 * position seen twice already ends the game, so it is scored by what really
 * happens; one seen once is merely discouraged, so the computer does not
 * drift into a repetition it did not mean.
 */
function historyAdjustment(game: Game, move: Move): number | null {
  const key = positionKey(applyMove(game.board, move), other(game.turn))
  const times = game.history.filter((entry) => entry.key === key).length
  if (times === 0) return null
  if (times === 1) return -REPEAT_PENALTY
  const status = play(game, move).status
  if (status.kind === 'won') return status.winner === game.turn ? MATE : -MATE
  return status.kind === 'draw' ? 0 : -REPEAT_PENALTY
}

/**
 * Iterative deepening to `options.depth`, keeping the last iteration that
 * finished. The node budget, not a clock, is what bounds it, so the same rng
 * always gives the same move.
 */
export function search(
  game: Game,
  options: SearchOptions,
  rng: Rng,
): SearchResult {
  const side = game.turn
  const budget: Budget = {
    nodes: 0,
    max: options.budget,
    quiescence: options.quiescence,
  }
  let ordered = byVictim(game.board, legalMoves(game))
  const adjustments = ordered.map((move) => historyAdjustment(game, move))
  // Drawn once per move rather than per iteration, so deepening does not
  // reshuffle moves the search already thinks are equal.
  const jitter = new Map(ordered.map((move) => [move, rng() * options.jitter]))
  const adjusted = new Map(ordered.map((move, i) => [move, adjustments[i]]))

  let result: SearchResult = {
    move: ordered[0],
    score: -Infinity,
    depth: 0,
    nodes: 0,
  }

  for (let depth = 1; depth <= options.depth; depth++) {
    const scores = new Map<Move, number>()
    let bestMove = ordered[0]
    let bestScore = -Infinity
    try {
      for (const move of ordered) {
        const adjustment = adjusted.get(move) ?? null
        let score: number
        if (adjustment !== null && Math.abs(adjustment) >= MATE) {
          // The move ends the game by repetition: no need to search it.
          score = adjustment
        } else if (adjustment === 0) {
          score = 0
        } else {
          // A window just below the best so far: anything that cannot beat it
          // even with the most favourable jitter fails low cheaply.
          const alpha = bestScore - options.jitter
          const raw = -negamax(
            applyMove(game.board, move),
            other(side),
            depth - 1,
            -MATE * 2,
            alpha === -Infinity ? MATE * 2 : -alpha,
            budget,
            1,
          )
          score = raw
          if (Math.abs(raw) < MATE / 2) {
            score += jitter.get(move)! + (adjustment ?? 0)
          }
        }
        scores.set(move, score)
        if (score > bestScore) {
          bestScore = score
          bestMove = move
        }
      }
    } catch (error) {
      if (!(error instanceof OutOfBudget)) throw error
      break
    }
    result = { move: bestMove, score: bestScore, depth, nodes: budget.nodes }
    // A forced win needs no deeper look.
    if (bestScore > MATE / 2) break
    ordered = [...ordered].sort(
      (a, b) => (scores.get(b) ?? -Infinity) - (scores.get(a) ?? -Infinity),
    )
  }
  return { ...result, nodes: budget.nodes }
}

/** Easy: the most valuable capture on offer, else anything at random. */
function greedyMove(game: Game, rng: Rng): Move {
  const moves = legalMoves(game)
  const captures = moves.filter((move) => game.board[move.to] !== null)
  if (captures.length === 0) return pick(moves, rng)
  const top = Math.max(...captures.map((m) => victimValue(game.board, m)))
  return pick(
    captures.filter((m) => victimValue(game.board, m) === top),
    rng,
  )
}

/**
 * The computer's move for the side to move. The game must still be in
 * progress, which guarantees there is at least one legal move.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Move {
  switch (difficulty) {
    case 'very-easy':
      return pick(legalMoves(game), rng)
    case 'easy':
      return greedyMove(game, rng)
    case 'medium':
      return search(
        game,
        {
          depth: MEDIUM_DEPTH,
          budget: MEDIUM_NODE_BUDGET,
          quiescence: 0,
          jitter: MEDIUM_JITTER,
        },
        rng,
      ).move
    case 'hard':
      return search(
        game,
        {
          depth: HARD_DEPTH,
          budget: HARD_NODE_BUDGET,
          quiescence: HARD_QUIESCENCE,
          jitter: HARD_JITTER,
        },
        rng,
      ).move
  }
}
