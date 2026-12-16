import type { Hit, Point } from './board'

/**
 * The rules of a 501 / 301 match: visits of three darts, busts, finishing on a
 * double, legs and the match. Every function returns new state rather than
 * changing what it was given.
 *
 * Seats are 0 and 1. Seat 0 is the setup's "first" role (the human, or
 * Player 1) and seat 1 the other side; who throws first is separate.
 */

export type Seat = 0 | 1
export type StartScore = 501 | 301
export type LegsToWin = 1 | 2 | 3

export interface MatchOptions {
  start: StartScore
  legsToWin: LegsToWin
}

export const DEFAULT_OPTIONS: MatchOptions = { start: 501, legsToWin: 1 }

/** One dart: what it hit, and where, so it can be drawn. */
export interface Dart {
  hit: Hit
  at: Point
}

export interface Leg {
  remaining: readonly [number, number]
  toThrow: Seat
  /** The thrower's score when this visit began -- what a bust goes back to. */
  visitStart: number
  /** The darts of the current visit, kept until the turn passes. */
  darts: readonly Dart[]
  /** Set once the visit has ended (three darts, a bust or a finish). */
  visitOver: boolean
  winner: Seat | null
}

export interface Match {
  options: MatchOptions
  legsWon: readonly [number, number]
  /** Who threw first in the current leg. */
  legStarter: Seat
  leg: Leg
  winner: Seat | null
}

/** What a dart did. Everything but `continue` ends the visit. */
export type Outcome = 'continue' | 'visit-over' | 'bust' | 'leg' | 'match'

export const DARTS_PER_VISIT = 3

export function other(seat: Seat): Seat {
  return seat === 0 ? 1 : 0
}

function newLeg(start: number, starter: Seat): Leg {
  return {
    remaining: [start, start],
    toThrow: starter,
    visitStart: start,
    darts: [],
    visitOver: false,
    winner: null,
  }
}

export function newMatch(
  options: MatchOptions = DEFAULT_OPTIONS,
  starter: Seat = 0,
): Match {
  return {
    options,
    legsWon: [0, 0],
    legStarter: starter,
    leg: newLeg(options.start, starter),
    winner: null,
  }
}

/**
 * True when a dart of `value` would bust from `remaining`: below zero, at
 * exactly 1 (no double is worth 1), or at zero without a double or the bull.
 */
export function isBust(remaining: number, hit: Hit): boolean {
  const after = remaining - hit.value
  return after < 0 || after === 1 || (after === 0 && !hit.double)
}

export function canThrow(match: Match): boolean {
  return match.winner === null && !match.leg.visitOver
}

export function dartsLeft(leg: Leg): number {
  return leg.visitOver ? 0 : DARTS_PER_VISIT - leg.darts.length
}

/** Points scored so far this visit: zero after a bust. */
export function visitTotal(leg: Leg): number {
  return leg.visitStart - leg.remaining[leg.toThrow]
}

function withRemaining(
  remaining: readonly [number, number],
  seat: Seat,
  value: number,
): [number, number] {
  const next: [number, number] = [remaining[0], remaining[1]]
  next[seat] = value
  return next
}

/** Throws one dart for whoever is to throw. */
export function throwDart(
  match: Match,
  dart: Dart,
): { match: Match; outcome: Outcome } {
  if (!canThrow(match)) throw new Error('No dart can be thrown now')

  const leg = match.leg
  const seat = leg.toThrow
  const darts = [...leg.darts, dart]

  if (isBust(leg.remaining[seat], dart.hit)) {
    const busted: Leg = {
      ...leg,
      darts,
      remaining: withRemaining(leg.remaining, seat, leg.visitStart),
      visitOver: true,
    }
    return { match: { ...match, leg: busted }, outcome: 'bust' }
  }

  const after = leg.remaining[seat] - dart.hit.value
  const remaining = withRemaining(leg.remaining, seat, after)

  if (after === 0) {
    const legsWon = withRemaining(match.legsWon, seat, match.legsWon[seat] + 1)
    const won = legsWon[seat] >= match.options.legsToWin
    return {
      match: {
        ...match,
        legsWon,
        leg: { ...leg, darts, remaining, visitOver: true, winner: seat },
        winner: won ? seat : null,
      },
      outcome: won ? 'match' : 'leg',
    }
  }

  const visitOver = darts.length === DARTS_PER_VISIT
  return {
    match: { ...match, leg: { ...leg, darts, remaining, visitOver } },
    outcome: visitOver ? 'visit-over' : 'continue',
  }
}

/** After a visit or a bust: the other side throws, from a clean board. */
export function passTurn(match: Match): Match {
  const leg = match.leg
  if (!leg.visitOver || leg.winner !== null) return match
  const toThrow = other(leg.toThrow)
  return {
    ...match,
    leg: {
      ...leg,
      toThrow,
      visitStart: leg.remaining[toThrow],
      darts: [],
      visitOver: false,
    },
  }
}

/**
 * After a leg is won and the match isn't: both sides go back to the starting
 * score and the first thrower alternates, whoever won.
 */
export function nextLeg(match: Match): Match {
  if (match.leg.winner === null || match.winner !== null) return match
  const legStarter = other(match.legStarter)
  return {
    ...match,
    legStarter,
    leg: newLeg(match.options.start, legStarter),
  }
}
