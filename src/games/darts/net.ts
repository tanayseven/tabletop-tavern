import type { NetGame } from '../../lib/net/protocol'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseTarget, DIFFICULTIES, SCATTER, scatter } from './ai'
import { AIM_LIMIT, hitAt, targetPoint, type Point } from './board'
import {
  DEFAULT_OPTIONS,
  newMatch,
  nextLeg,
  passTurn,
  throwDart,
  type LegsToWin,
  type Match,
  type MatchOptions,
  type Seat,
  type StartScore,
} from './game'
import { HUMAN_SCATTER, SWAY_LOOP, swayAt, type Landed } from './throwing'

/**
 * Darts as the host runs it online. Players 0 and 1 are the two seats, as at
 * one device.
 *
 * A throw travels as what the local screen has at the moment of release: the
 * aim point and the step of the sight's sway loop. The host adds the sway and
 * the same small landing scatter a local throw gets, using its own random
 * stream, so where the dart lands is decided once, on the host, and everyone
 * sees that dart.
 *
 * Instead of the local game's second-long review, a finished visit (or leg)
 * stays on the board until the next dart is thrown: the next throw first
 * passes the turn, or starts the next leg, exactly as the review would have.
 */

export interface OnlineState {
  options: MatchOptions
  /** Who threw first in the first leg; Play Again keeps it, as locally. */
  starter: Seat
  match: Match
  /** The last dart thrown, for the status line and its flight. */
  last: Landed | null
  /** Bumped on every dart, so screens know a new one is in the air. */
  seq: number
}

export type Action =
  { type: 'throw'; x: number; y: number; t: number } | { type: 'again' }

const START_OPTIONS: readonly StartScore[] = [501, 301]
const LEG_OPTIONS: readonly LegsToWin[] = [1, 2, 3]

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'again') return { type: 'again' }
  if (a.type !== 'throw') return null
  const { x, y, t } = a
  if (typeof x !== 'number' || typeof y !== 'number') return null
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  // The local screen never lets the aim leave the drawn board.
  if (Math.hypot(x, y) > AIM_LIMIT + 1e-9) return null
  if (!Number.isInteger(t) || (t as number) < 0 || (t as number) >= SWAY_LOOP)
    return null
  return { type: 'throw', x, y, t: t as number }
}

/**
 * The match as the next dart finds it: a finished visit hands over to the
 * other side, and a finished leg starts the next one.
 */
export function pending(match: Match): Match {
  if (match.winner !== null || !match.leg.visitOver) return match
  return match.leg.winner !== null ? nextLeg(match) : passTurn(match)
}

/** Who throws the next dart, or `null` once the match is won. */
export function nextThrower(state: OnlineState): Seat | null {
  if (state.match.winner !== null) return null
  return pending(state.match).leg.toThrow
}

function readOptions(values: Record<string, string>): MatchOptions {
  const start = Number(values.start) as StartScore
  const legsToWin = Number(values.legs) as LegsToWin
  return {
    start: START_OPTIONS.includes(start) ? start : DEFAULT_OPTIONS.start,
    legsToWin: LEG_OPTIONS.includes(legsToWin)
      ? legsToWin
      : DEFAULT_OPTIONS.legsToWin,
  }
}

/**
 * How much the computer scatters its aim point. The host adds the human
 * landing scatter on top of every throw, so the computer's own share is
 * reduced to keep its overall spread at its level's.
 */
function computerSpread(difficulty: Difficulty): number {
  return Math.sqrt(Math.max(0, SCATTER[difficulty] ** 2 - HUMAN_SCATTER ** 2))
}

function clampAim(point: Point): Point {
  const r = Math.hypot(point.x, point.y)
  // Just inside the limit, so rounding never pushes it over.
  const limit = AIM_LIMIT - 1e-6
  if (r <= limit) return point
  return { x: (point.x * limit) / r, y: (point.y * limit) / r }
}

export const darts: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  options: [
    {
      id: 'start',
      label: 'Starting score',
      choices: START_OPTIONS.map((start) => ({
        id: String(start),
        label: String(start),
      })),
    },
    {
      id: 'legs',
      label: 'Match length',
      choices: LEG_OPTIONS.map((legs) => ({
        id: String(legs),
        label: `First to ${legs} leg${legs === 1 ? '' : 's'}`,
      })),
    },
  ],

  init(_players: number, rng: Rng, values): OnlineState {
    // The host's coin decides who throws first.
    const starter: Seat = rng() < 0.5 ? 0 : 1
    const options = readOptions(values)
    return {
      options,
      starter,
      match: newMatch(options, starter),
      last: null,
      seq: 0,
    }
  },

  toAct(state) {
    const next = nextThrower(state)
    // Once the match is won, either player may start another.
    return next === null ? [0, 1] : [next]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'again') {
      if (state.match.winner === null) return null
      return {
        ...state,
        match: newMatch(state.options, state.starter),
        last: null,
        seq: state.seq + 1,
      }
    }

    if (nextThrower(state) !== player) return null
    const match = pending(state.match)
    const seat = match.leg.toThrow
    const sway = swayAt(action.t)
    const at = scatter(
      { x: action.x + sway.x, y: action.y + sway.y },
      HUMAN_SCATTER,
      rng,
    )
    const dart = { hit: hitAt(at), at }
    const result = throwDart(match, dart)
    return {
      ...state,
      match: result.match,
      last: {
        seat,
        dart,
        outcome: result.outcome,
        visitStart: match.leg.visitStart,
      },
      seq: state.seq + 1,
    }
  },

  // Nothing is hidden in Darts.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (state.match.winner !== null) return null
      const match = pending(state.match)
      const remaining = match.leg.remaining[match.leg.toThrow]
      const target = chooseTarget(remaining, difficulty)
      const aim = clampAim(
        scatter(targetPoint(target), computerSpread(difficulty), rng),
      )
      // Step 0 of the sway loop is no sway at all: the computer's sight
      // doesn't sway, locally either.
      return { type: 'throw', x: aim.x, y: aim.y, t: 0 }
    },
  },
}
