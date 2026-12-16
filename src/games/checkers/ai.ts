import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  apply,
  crowns,
  DRAW_AFTER_QUIET_MOVES,
  homeRank,
  legalMoves,
  rankOf,
  SQUARE_COUNT,
  status,
  type Game,
  type Move,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// As in Advanced Tic Tac Toe, deliberately not Tic Tac Toe's "plays
// perfectly": checkers is solved, but only with a database this app will never
// carry, so Hard looks a few moves ahead and can be beaten.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Moves at random, capturing only when it must.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Grabs the biggest capture and crowns when it can.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: "Won't give a piece away, but misses two-move tricks.",
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks several moves ahead. Strong, but not unbeatable.',
  },
]

/** How deep Hard searches, and the cap that keeps that search honest. */
export const HARD_DEPTH = 5
export const HARD_NODE_BUDGET = 20_000

export const MAN_VALUE = 100
export const KING_VALUE = 160
const ADVANCE_VALUE = 3
const BACK_ROW_VALUE = 8
const WIN_SCORE = 1_000_000

/** Medium's touch of randomness: well under a man, so it never sells one. */
const MEDIUM_NOISE = 12

export interface SearchResult {
  move: Move
  score: number
  depth: number
  nodes: number
}

/** What a capture takes, with a king counting for more than a man. */
function captureValue(game: Game, move: Move): number {
  return move.captures.reduce(
    (sum, square) => sum + (game.board[square]?.king ? KING_VALUE : MAN_VALUE),
    0,
  )
}

function easyMove(game: Game, moves: readonly Move[], rng: Rng): Move {
  // Captures are compulsory, so if the first move captures, they all do.
  if (moves[0].captures.length > 0) {
    const best = Math.max(...moves.map((move) => captureValue(game, move)))
    return pick(
      moves.filter((move) => captureValue(game, move) === best),
      rng,
    )
  }
  const crowning = moves.filter((move) => crowns(game, move))
  return pick(crowning.length > 0 ? crowning : moves, rng)
}

/**
 * A position's worth from `side`'s point of view: material, how far its men
 * have advanced, and whether its back row still guards against the enemy
 * crowning. Exported so the weighting can be tested directly.
 */
export function evaluate(game: Game, side: Side, ply = 0): number {
  const result = status(game)
  if (result.kind === 'won') {
    // Sooner is better for the winner and later for the loser, so a forced
    // win is taken rather than stalled.
    return result.winner === side ? WIN_SCORE - ply : ply - WIN_SCORE
  }
  if (result.kind === 'draw') return 0
  return material(game, side)
}

/** `evaluate` without the end-of-game check, for positions known to be live. */
function material(game: Game, side: Side): number {
  let score = 0
  for (let square = 0; square < SQUARE_COUNT; square++) {
    const piece = game.board[square]
    if (!piece) continue
    let value: number
    if (piece.king) {
      value = KING_VALUE
    } else {
      const start = homeRank(piece.side)
      value = MAN_VALUE + ADVANCE_VALUE * Math.abs(rankOf(square) - start)
      if (rankOf(square) === start) value += BACK_ROW_VALUE
    }
    score += piece.side === side ? value : -value
  }
  return score
}

/**
 * Medium: plays each of its moves, assumes the best reply against it, and
 * judges what is left. Two plies, so a piece left hanging is seen and a
 * sacrifice that wins it back is not.
 */
export function mediumScore(game: Game, side: Side, move: Move): number {
  const after = apply(game, move)
  const result = status(after)
  if (result.kind !== 'in-progress') return evaluate(after, side, 1)

  let worst = Infinity
  for (const reply of legalMoves(after)) {
    const score = evaluate(apply(after, reply), side, 2)
    if (score < worst) worst = score
  }
  return worst
}

function mediumMove(
  game: Game,
  side: Side,
  moves: readonly Move[],
  rng: Rng,
): Move {
  let best = moves[0]
  let bestScore = -Infinity
  for (const move of moves) {
    const score = mediumScore(game, side, move) + rng() * MEDIUM_NOISE
    if (score > bestScore) {
      bestScore = score
      best = move
    }
  }
  return best
}

interface Budget {
  nodes: number
  limit: number
}

class BudgetExhausted extends Error {}

/** Biggest captures, then crownings, first -- they are where cutoffs live. */
function ordered(game: Game, moves: readonly Move[]): Move[] {
  const key = (move: Move) =>
    move.captures.length * 10 + (crowns(game, move) ? 5 : 0)
  return [...moves].sort((a, b) => key(b) - key(a))
}

function negamax(
  game: Game,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  budget: Budget,
): number {
  if (++budget.nodes > budget.limit) throw new BudgetExhausted()

  // The end-of-game checks inline, rather than through `status`, which would
  // generate the moves a second time at every node.
  const moves = legalMoves(game)
  if (moves.length === 0) return ply - WIN_SCORE
  if (game.quietMoves >= DRAW_AFTER_QUIET_MOVES) return 0

  // At the horizon, keep going while a capture is pending, so the search never
  // stops counting halfway through an exchange. Captures always shrink the
  // board, so this extension cannot run forever -- and the budget caps it too.
  const capturing = moves[0].captures.length > 0
  if (depth <= 0 && !capturing) return material(game, game.turn)

  let best = -Infinity
  let a = alpha
  for (const move of ordered(game, moves)) {
    const score = -negamax(
      apply(game, move),
      depth - 1,
      ply + 1,
      -beta,
      -a,
      budget,
    )
    if (score > best) best = score
    if (best > a) a = best
    if (a >= beta) break
  }
  return best
}

/**
 * Iteratively deepened alpha-beta, bounded by a *node* count rather than a
 * clock, so the same position yields the same move on every machine. When the
 * budget runs out mid-iteration that iteration is abandoned and the best move
 * of the last completed depth stands.
 *
 * Fully deterministic: no randomness at all, ties go to the first move in the
 * search's own order.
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

  let moves = ordered(game, legalMoves(game))
  let best: SearchResult = { move: moves[0], score: 0, depth: 0, nodes: 0 }
  // A single legal move needs no thought -- forced captures are common.
  if (moves.length === 1) return best

  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      const scored = moves.map((move) => ({
        move,
        value: -negamax(
          apply(game, move),
          depth - 1,
          1,
          -Infinity,
          Infinity,
          budget,
        ),
      }))
      const top = Math.max(...scored.map((s) => s.value))
      best = {
        move: (scored.find((s) => s.value === top) as { move: Move }).move,
        score: top,
        depth,
        nodes: budget.nodes,
      }
      // Search the best move first next time round. A stable sort keeps the
      // remaining order, so this stays deterministic.
      moves = [...scored].sort((x, y) => y.value - x.value).map((s) => s.move)
      if (Math.abs(top) >= WIN_SCORE - 1000) break
    } catch (error) {
      if (error instanceof BudgetExhausted) break
      throw error
    }
  }

  return { ...best, nodes: budget.nodes }
}

/**
 * Picks the next move for the side to move at the given difficulty. Callers
 * must check the game is still in progress first -- a finished game has no
 * move.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Move {
  const moves = legalMoves(game)
  if (moves.length === 0) throw new Error('No legal move: the game is over')

  switch (difficulty) {
    case 'very-easy':
      return pick(moves, rng)
    case 'easy':
      return easyMove(game, moves, rng)
    case 'medium':
      return mediumMove(game, game.turn, moves, rng)
    case 'hard':
      return search(game).move
  }
}
