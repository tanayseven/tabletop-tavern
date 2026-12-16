import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  destination,
  HOME,
  isSafeSquare,
  LAST_TRACK,
  move,
  movableTokens,
  threats,
  trackSquare,
  victims,
  YARD,
  type Game,
} from './game'

export type { Rng } from '../shared/difficulty'

/**
 * Three levels rather than the Tic Tac Toe games' four: the dice decide so
 * much of a game that a fourth would promise a difference nobody could feel.
 * The names are the shared ones, so they mean roughly the same everywhere.
 */
export type LudoDifficulty = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

// No level promises to win, because nobody chooses their dice -- so Hard's
// blurb says "strong" and stops there.
export const DIFFICULTIES: readonly (DifficultyOption & {
  id: LudoDifficulty
})[] = [
  { id: 'easy', label: 'Easy', blurb: 'Moves any token it can, at random.' },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Takes every capture, and heads for safety when it can.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Weighs every move and keeps out of reach. Strong, but dice are dice.',
  },
]

/** Everything the computer players want to know about one legal move. */
export interface MoveInfo {
  readonly token: number
  readonly from: number
  readonly to: number
  /** How far each captured token had travelled from its own start. */
  readonly capturedProgress: readonly number[]
  /** Ends on a safe square, in the home column, or home. */
  readonly safeAfter: boolean
  /** Ends on a safe square of the shared track. */
  readonly landsSafe: boolean
  /** Opponents within one roll of the token where it stands now. */
  readonly dangerBefore: number
  /** Opponents within one roll of where it would stop, after any capture. */
  readonly dangerAfter: number
}

/** Describes every move the roll that is showing allows, in token order. */
export function describeMoves(game: Game): MoveInfo[] {
  const seat = game.turn
  const roll = game.roll
  if (roll === null) return []
  return movableTokens(game).map((token) => {
    const from = game.tokens[seat][token]
    const to = destination(from, roll)
    const before = trackSquare(seat, from)
    const after = trackSquare(seat, to)
    // Danger after the move is read from the board *after* it, so a token it
    // captures is no longer counted as a threat.
    const next = move(game, token)
    return {
      token,
      from,
      to,
      capturedProgress: victims(game, seat, to).map(
        (hit) => game.tokens[hit.seat][hit.token],
      ),
      safeAfter: after === null || isSafeSquare(after),
      landsSafe: after !== null && isSafeSquare(after),
      dangerBefore: before === null ? 0 : threats(game, seat, before),
      dangerAfter: after === null ? 0 : threats(next, seat, after),
    }
  })
}

/**
 * Hard's valuation of one move. Captures are worth more the further the
 * victim had come; getting home or into the home column, bringing a new token
 * out and landing safe are all rewarded. Danger is weighed by how far the
 * token has travelled, since a token hit near home costs a whole lap: moving a
 * threatened token earns back what it stood to lose, and stopping within reach
 * of an opponent costs what it would.
 */
export function hardScore(m: MoveInfo): number {
  let score = m.to * 0.2
  for (const progress of m.capturedProgress) score += 30 + progress * 0.5
  if (m.to === HOME) score += 30
  else if (m.from <= LAST_TRACK && m.to > LAST_TRACK) score += 25
  if (m.from === YARD) score += 12
  score += m.dangerBefore * (10 + m.from * 0.4)
  score -= m.dangerAfter * (10 + m.to * 0.4)
  if (m.landsSafe) score += 6
  return score
}

/** Medium's preferences, most important first: capture, safety, furthest along. */
function mediumKey(m: MoveInfo): number[] {
  return [m.capturedProgress.length > 0 ? 1 : 0, m.safeAfter ? 1 : 0, m.from]
}

/** The first move with the greatest key; earlier tokens win ties. */
function best(moves: readonly MoveInfo[], key: (m: MoveInfo) => number[]) {
  let top = moves[0]
  let topKey = key(top)
  for (const m of moves.slice(1)) {
    const k = key(m)
    const i = k.findIndex((value, j) => value !== topKey[j])
    if (i >= 0 && k[i] > topKey[i]) {
      top = m
      topKey = k
    }
  }
  return top
}

/**
 * The token the computer moves with the roll that is showing. Only ever one of
 * `movableTokens(game)`; call it only when that list is non-empty. At most
 * sixteen moves are looked at, one ply deep, so it never keeps the screen
 * waiting.
 *
 * Only Easy uses `rng`; Medium and Hard give the same token for the same
 * position and roll every time.
 */
export function chooseToken(
  game: Game,
  difficulty: LudoDifficulty,
  rng: Rng = Math.random,
): number {
  const moves = describeMoves(game)
  if (moves.length === 0) throw new Error('No token can move')
  switch (difficulty) {
    case 'easy':
      return pick(moves, rng).token
    case 'medium':
      return best(moves, mediumKey).token
    case 'hard':
      return best(moves, (m) => [hardScore(m)]).token
  }
}
