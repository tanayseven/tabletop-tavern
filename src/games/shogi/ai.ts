import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  applyMove,
  captureMoves,
  capturedBy,
  HAND_KINDS,
  inCheck,
  isDrop,
  kingSquare,
  play,
  positionKey,
  positionMoves,
  rowOf,
  columnOf,
  type Game,
  type Kind,
  type Move,
  type Piece,
  type Position,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Chess's and Advanced Tic Tac Toe's, and unlike Tic Tac Toe's: shogi
// cannot be searched to the end, so Hard's blurb promises strength, never
// perfection.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Moves and drops completely at random.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Grabs whatever it can capture, without checking the cost.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Looks at your reply to each move. Takes a mate in one.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Looks three moves ahead and stops mating threats. Strong, but beatable.',
  },
]

/** Hard's deepest iteration, and its cap on work: see `search`. */
export const HARD_DEPTH = 4
export const HARD_BUDGET = 400_000
const MEDIUM_BUDGET = 40_000

/** Unpromoted values, in hundredths of a pawn. */
export const VALUES: Record<Kind, number> = {
  king: 0,
  pawn: 100,
  lance: 300,
  knight: 350,
  silver: 500,
  gold: 550,
  bishop: 800,
  rook: 1000,
}

/** Promoted values. Golds and kings never promote, so they are absent. */
const PROMOTED: Partial<Record<Kind, number>> = {
  pawn: 550,
  lance: 500,
  knight: 500,
  silver: 550,
  bishop: 1050,
  rook: 1250,
}

/** A piece in hand can go anywhere, so it is worth a little more. */
const IN_HAND = 1.1

const MATE = 1_000_000

export function worth(piece: Piece): number {
  return piece.promoted ? PROMOTED[piece.kind]! : VALUES[piece.kind]
}

// ---------------------------------------------------------------------------
// Judging a position.

/**
 * Static score of `position` for `side`: material on the board and in hand,
 * plus a small bonus for golds and silvers standing guard beside their king --
 * the "castle" every shogi player builds. Exported so it can be tested.
 */
export function evaluate(position: Position, side: Side): number {
  const { board, hands } = position
  let score = 0
  for (let i = 0; i < 81; i++) {
    const piece = board[i]
    if (!piece) continue
    score += piece.side === side ? worth(piece) : -worth(piece)
  }
  for (const kind of HAND_KINDS) {
    const net =
      hands[side][kind] - hands[side === 'sente' ? 'gote' : 'sente'][kind]
    score += net * VALUES[kind] * IN_HAND
  }
  for (const s of ['sente', 'gote'] as const) {
    const king = kingSquare(board, s)
    if (king < 0) continue
    let guards = 0
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = rowOf(king) + dr
        const c = columnOf(king) + dc
        if (r < 0 || r > 8 || c < 0 || c > 8) continue
        const p = board[r * 9 + c]
        if (p && p.side === s && (p.kind === 'gold' || p.kind === 'silver'))
          guards++
      }
    }
    score += (s === side ? 15 : -15) * Math.min(guards, 3)
  }
  return Math.round(score)
}

/** What a move wins outright: the piece it takes and any promotion. */
function gain(position: Position, move: Move): number {
  let value = 0
  const victim = capturedBy(position, move)
  if (victim) value += worth(victim) + VALUES[victim.kind] * IN_HAND
  if (!isDrop(move) && move.promote) {
    const piece = position.board[move.from]!
    value += PROMOTED[piece.kind]! - VALUES[piece.kind]
  }
  return value
}

// ---------------------------------------------------------------------------
// Easy: the biggest gain right now, otherwise anything.

function easyMove(game: Game, rng: Rng): Move {
  const gains = game.legal.map((m) => gain(game.position, m))
  const best = Math.max(...gains)
  if (best <= 0) return pick(game.legal, rng)
  return pick(
    game.legal.filter((_, i) => gains[i] === best),
    rng,
  )
}

// ---------------------------------------------------------------------------
// Medium and Hard: a capped alpha-beta search.

interface Options {
  /** Deepest full-width iteration. */
  depth: number
  /** How many captures in a row to follow past it. */
  quiescence: number
  /**
   * Whether a side in check at the end of the line looks for an escape. With
   * it the search sees a checkmate the opponent threatens; without it, as for
   * Medium, it does not.
   */
  evasions: boolean
  /** Work cap: positions visited plus moves generated. */
  budget: number
}

const MEDIUM: Options = {
  depth: 2,
  quiescence: 4,
  evasions: false,
  budget: MEDIUM_BUDGET,
}
const HARD: Options = {
  depth: HARD_DEPTH,
  quiescence: 6,
  evasions: true,
  budget: HARD_BUDGET,
}

/** How much Medium's judgement wobbles, so its games don't repeat. */
const MEDIUM_NOISE = 20

class BudgetExhausted extends Error {}

interface Search {
  readonly options: Options
  work: number
}

function spend(search: Search, amount: number) {
  search.work += amount
  if (search.work > search.options.budget) throw new BudgetExhausted()
}

/** Captures and promotions first, by what they win; drops last. */
function orderMoves(
  position: Position,
  moves: readonly Move[],
  first?: Move,
): Move[] {
  const key = (move: Move) => {
    if (move === first) return Infinity
    let score = gain(position, move)
    if (!isDrop(move) && score > 0)
      score -= worth(position.board[move.from]!) / 10
    if (isDrop(move)) score -= 1
    return score
  }
  // Array.prototype.sort is stable, so equal moves keep generation order and
  // the search stays deterministic.
  return moves
    .map((move) => ({ move, key: key(move) }))
    .sort((a, b) => b.key - a.key)
    .map((m) => m.move)
}

/** Follows captures until the position is quiet, so no exchange is cut short. */
function quiesce(
  position: Position,
  alpha: number,
  beta: number,
  depth: number,
  ply: number,
  search: Search,
): number {
  spend(search, 1)
  if (search.options.evasions && inCheck(position)) {
    // Standing still is not an option in check: every escape is tried, and
    // having none is a loss. This is what lets Hard see a mate coming.
    const moves = positionMoves(position)
    spend(search, moves.length)
    if (moves.length === 0) return ply - MATE
    if (depth === 0) return evaluate(position, position.turn)
    let best = -Infinity
    for (const move of orderMoves(position, moves)) {
      const score = -quiesce(
        applyMove(position, move),
        -beta,
        -alpha,
        depth - 1,
        ply + 1,
        search,
      )
      if (score > best) best = score
      if (best > alpha) alpha = best
      if (alpha >= beta) break
    }
    return best
  }

  const standPat = evaluate(position, position.turn)
  if (depth === 0 || standPat >= beta) return standPat
  if (standPat > alpha) alpha = standPat
  const moves = captureMoves(position)
  spend(search, moves.length)
  for (const move of orderMoves(position, moves)) {
    const score = -quiesce(
      applyMove(position, move),
      -beta,
      -alpha,
      depth - 1,
      ply + 1,
      search,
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
  search: Search,
): number {
  if (depth === 0) {
    return quiesce(
      position,
      alpha,
      beta,
      search.options.quiescence,
      ply,
      search,
    )
  }
  spend(search, 1)
  const moves = positionMoves(position)
  spend(search, moves.length)
  // No legal move loses in shogi, in check or not. Sooner mates score higher.
  if (moves.length === 0) return ply - MATE

  let best = -Infinity
  for (const move of orderMoves(position, moves)) {
    const score = -negamax(
      applyMove(position, move),
      depth - 1,
      ply + 1,
      -beta,
      -alpha,
      search,
    )
    if (score > best) best = score
    if (best > alpha) alpha = best
    if (alpha >= beta) break
  }
  return best
}

export interface SearchResult {
  move: Move
  score: number
  /** The deepest iteration that finished inside the budget. */
  depth: number
  /** Work done: positions visited plus moves generated. */
  work: number
}

/**
 * Iteratively deepened alpha-beta, capped by a count of work rather than by a
 * clock -- the same reasoning as Chess's: a work budget gives the same move
 * on every machine, so the search is reproducible and its tests are not
 * flaky. If the budget runs out mid-iteration, the last completed one's move
 * stands. Work counts generated moves as well as positions, because a shogi
 * position with a full hand has hundreds of drops and costs far more than one
 * without.
 *
 * The root is the one place the game's history is consulted: a move that
 * would complete a fourfold repetition scores as the result it would bring
 * (a draw, or a loss for perpetual check), not by material.
 *
 * `noise` (with `rng`) wobbles each root move's score by up to that much, for
 * Medium. The root window is widened by twice the noise, so a move cut off
 * by the window can never win on its wobble alone.
 */
export function search(
  game: Game,
  options: Partial<Options> = {},
  noise = 0,
  rng: Rng = Math.random,
): SearchResult {
  const opts: Options = { ...HARD, ...options }
  const state: Search = { options: opts, work: 0 }
  const position = game.position
  const me = position.turn

  const repeated = new Map<Move, number>()
  for (const move of game.legal) {
    const key = positionKey(applyMove(position, move))
    if (game.history.filter((k) => k === key).length >= 3) {
      const result = play(game, move).status
      repeated.set(
        move,
        result.kind === 'won'
          ? result.winner === me
            ? MATE - 1
            : 1 - MATE
          : 0,
      )
    }
  }

  // A mate in one is looked for directly, before any search. Medium's depth-2
  // iteration does not finish when both hands are full (hundreds of drops a
  // side), and its depth-1 fallback never asks whether the reply exists -- so
  // without this it missed a mate in one the doc says it always takes. Only
  // checking moves can mate, and they are few, so this costs little.
  for (const move of orderMoves(position, game.legal)) {
    const after = applyMove(position, move)
    if (!inCheck(after)) continue
    state.work += 1
    if (positionMoves(after).length === 0) {
      return { move, score: MATE - 1, depth: 1, work: state.work }
    }
  }

  const rootMoves = orderMoves(position, game.legal)
  let best: SearchResult = {
    move: rootMoves[0],
    score: -Infinity,
    depth: 0,
    work: 0,
  }
  for (let depth = 1; depth <= opts.depth; depth++) {
    try {
      let bestRaw = -Infinity
      let bestNoisy = -Infinity
      let bestMove = rootMoves[0]
      for (const move of orderMoves(position, rootMoves, best.move)) {
        const alpha = bestRaw - 2 * noise
        const raw =
          repeated.get(move) ??
          -negamax(
            applyMove(position, move),
            depth - 1,
            1,
            -Infinity,
            -alpha,
            state,
          )
        const noisy = raw + (noise ? (rng() * 2 - 1) * noise : 0)
        if (raw > bestRaw) bestRaw = raw
        if (noisy > bestNoisy) {
          bestNoisy = noisy
          bestMove = move
        }
      }
      best = { move: bestMove, score: bestNoisy, depth, work: state.work }
      // A forced win found: deeper looks cannot improve on it.
      if (bestRaw > MATE / 2) break
    } catch (error) {
      if (error instanceof BudgetExhausted) break
      throw error
    }
  }
  return { ...best, work: state.work }
}

/**
 * Picks the next move for the side to move at the given difficulty. Callers
 * must check the game is still in progress first -- a finished game has no
 * move. Hard ignores `rng`: it is deterministic by design.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Move {
  switch (difficulty) {
    case 'very-easy':
      return pick(game.legal, rng)
    case 'easy':
      return easyMove(game, rng)
    case 'medium':
      return search(game, MEDIUM, MEDIUM_NOISE, rng).move
    case 'hard':
      return search(game, HARD).move
  }
}
