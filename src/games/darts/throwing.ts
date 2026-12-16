import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseTarget, computerThrow, scatter } from './ai'
import {
  clampAim,
  hitAt,
  targetPoint,
  type Point,
  type TargetId,
} from './board'
import {
  passTurn,
  nextLeg,
  throwDart,
  type Dart,
  type Match,
  type Outcome,
  type Seat,
} from './game'

/**
 * The real-time part of Darts: the swaying sight, darts in flight, the
 * computer's pause before each throw and the short review after a visit.
 *
 * It runs in fixed steps of a sixtieth of a second, whatever the screen's
 * refresh rate, so the sway's rhythm and a dart's flight take the same time on
 * every device. `update` is one step; the component turns elapsed time into a
 * number of steps with `stepsFor`. Nothing here reads a clock or the DOM, so
 * pausing is simply not calling `update`, and a test can drive it step by
 * step.
 */

export const STEPS_PER_SECOND = 60
export const STEP_MS = 1000 / STEPS_PER_SECOND

/** About a third of a second in the air. */
export const FLIGHT_STEPS = 20
/** About two-thirds of a second before each computer dart. */
export const COMPUTER_WAIT_STEPS = 40
/** About a second showing the result of a visit or a leg. */
export const REVIEW_STEPS = 60

/** The sway's reach along x; y reaches four-fifths of it. */
export const SWAY = 10
/** Steps per sway cycle on each axis. Coprime, so the loop is long but fixed. */
export const SWAY_PERIODS = [150, 97] as const
export const SWAY_LOOP = SWAY_PERIODS[0] * SWAY_PERIODS[1]

/** The human's landing scatter, in board units -- "a few units". */
export const HUMAN_SCATTER = 4

/** Who throws for a seat: a person, or the computer at a difficulty. */
export type Thrower = 'human' | Difficulty

export type Phase = 'aim' | 'computer' | 'flight' | 'review' | 'over'

/** The last thing that happened, for the status line. */
export interface Landed {
  seat: Seat
  dart: Dart
  outcome: Outcome
  /** The thrower's score when the visit began. */
  visitStart: number
}

export interface Throwing {
  match: Match
  throwers: readonly [Thrower, Thrower]
  phase: Phase
  /** Steps run since the match began; the sway is a function of it. */
  clock: number
  /** Each seat's aim point. It stays put between darts and visits. */
  aims: readonly [Point, Point]
  /** The computer's chosen target while it is throwing. */
  target: TargetId | null
  /** Where the dart in the air will land. */
  flight: Point | null
  /** Steps left in the current flight, computer wait or review. */
  wait: number
  last: Landed | null
}

/** Options that change how a throw resolves, not what the rules are. */
export interface ThrowEnv {
  rng: Rng
  /** Reduced motion: no flight, and the sight stands still. */
  reduced: boolean
}

const START_AIM = targetPoint('T20')

/** The sight's offset from the aim point at step `t` of its loop. */
export function swayAt(t: number): Point {
  return {
    x: SWAY * Math.sin((2 * Math.PI * t) / SWAY_PERIODS[0]),
    y: 0.8 * SWAY * Math.sin((2 * Math.PI * t) / SWAY_PERIODS[1]),
  }
}

export function isComputerSeat(state: Throwing, seat: Seat): boolean {
  return state.throwers[seat] !== 'human'
}

/** Where the sight is drawn: swaying only while a human is aiming. */
export function sightAt(state: Throwing, reduced: boolean): Point {
  const aim = state.aims[state.match.leg.toThrow]
  if (state.phase !== 'aim' || reduced) return aim
  const sway = swayAt(state.clock)
  return { x: aim.x + sway.x, y: aim.y + sway.y }
}

function withAim(
  aims: readonly [Point, Point],
  seat: Seat,
  point: Point,
): [Point, Point] {
  const next: [Point, Point] = [aims[0], aims[1]]
  next[seat] = point
  return next
}

/** Sets up whoever is to throw next: a human aims, the computer picks. */
function beginDart(state: Throwing): Throwing {
  const match = state.match
  if (match.winner !== null) {
    return { ...state, phase: 'over', target: null, flight: null, wait: 0 }
  }
  const seat = match.leg.toThrow
  const thrower = state.throwers[seat]
  if (thrower === 'human') {
    return { ...state, phase: 'aim', target: null, flight: null, wait: 0 }
  }
  // The computer's sight jumps straight to its target rather than swaying.
  const target = chooseTarget(match.leg.remaining[seat], thrower)
  return {
    ...state,
    phase: 'computer',
    target,
    flight: null,
    aims: withAim(state.aims, seat, targetPoint(target)),
    wait: COMPUTER_WAIT_STEPS,
  }
}

export function startThrowing(
  match: Match,
  throwers: readonly [Thrower, Thrower],
): Throwing {
  return beginDart({
    match,
    throwers,
    phase: 'aim',
    clock: 0,
    aims: [START_AIM, START_AIM],
    target: null,
    flight: null,
    wait: 0,
    last: null,
  })
}

/** Moves the thrower's aim. Only a human, only while aiming; never throws. */
export function setAim(state: Throwing, point: Point): Throwing {
  if (state.phase !== 'aim') return state
  const seat = state.match.leg.toThrow
  return { ...state, aims: withAim(state.aims, seat, clampAim(point)) }
}

export function nudgeAim(state: Throwing, dx: number, dy: number): Throwing {
  const aim = state.aims[state.match.leg.toThrow]
  return setAim(state, { x: aim.x + dx, y: aim.y + dy })
}

/** A dart lands: score it, then go on to the next dart or the review. */
function land(state: Throwing, at: Point): Throwing {
  const seat = state.match.leg.toThrow
  const visitStart = state.match.leg.visitStart
  const dart: Dart = { hit: hitAt(at), at }
  const { match, outcome } = throwDart(state.match, dart)
  const next: Throwing = {
    ...state,
    match,
    flight: null,
    last: { seat, dart, outcome, visitStart },
  }
  if (outcome === 'continue') return beginDart(next)
  if (outcome === 'match') return beginDart(next)
  return { ...next, phase: 'review', target: null, wait: REVIEW_STEPS }
}

/** Sends a dart towards `at`: in flight, or straight in with reduced motion. */
function launch(state: Throwing, at: Point, env: ThrowEnv): Throwing {
  if (env.reduced) return land(state, at)
  return { ...state, phase: 'flight', flight: at, wait: FLIGHT_STEPS }
}

/**
 * The human releases a dart at the sight's position right now, plus a small
 * scatter. Ignored unless a human is aiming -- so a second press while a dart
 * is in the air does nothing.
 *
 * With reduced motion the sight stands still, so to keep the game equally
 * hard the throw takes the sway from a random moment of its loop instead: it
 * lands exactly as a normal throw released at a random instant would.
 */
export function release(state: Throwing, env: ThrowEnv): Throwing {
  if (state.phase !== 'aim') return state
  const aim = state.aims[state.match.leg.toThrow]
  const sway = swayAt(
    env.reduced ? Math.floor(env.rng() * SWAY_LOOP) : state.clock,
  )
  const at = scatter(
    { x: aim.x + sway.x, y: aim.y + sway.y },
    HUMAN_SCATTER,
    env.rng,
  )
  return launch(state, at, env)
}

/** One fixed step of a sixtieth of a second. */
export function update(state: Throwing, env: ThrowEnv): Throwing {
  if (state.phase === 'over') return state
  const ticked: Throwing = { ...state, clock: state.clock + 1 }

  switch (ticked.phase) {
    case 'aim':
    case 'over':
      return ticked
    case 'flight':
      if (ticked.wait > 1) return { ...ticked, wait: ticked.wait - 1 }
      return land(ticked, ticked.flight ?? ticked.aims[0])
    case 'computer': {
      if (ticked.wait > 1) return { ...ticked, wait: ticked.wait - 1 }
      const thrower = ticked.throwers[ticked.match.leg.toThrow]
      if (thrower === 'human' || ticked.target === null) return ticked
      return launch(ticked, computerThrow(ticked.target, thrower, env.rng), env)
    }
    case 'review': {
      if (ticked.wait > 1) return { ...ticked, wait: ticked.wait - 1 }
      const match =
        ticked.match.leg.winner !== null
          ? nextLeg(ticked.match)
          : passTurn(ticked.match)
      return beginDart({ ...ticked, match, last: null })
    }
  }
}

/** A fixed-step clock: elapsed time in, whole steps out. */
export interface StepClock {
  /** Milliseconds not yet turned into a step. */
  carry: number
}

/** More than this many steps in one frame means the tab was asleep: drop them. */
export const MAX_STEPS_PER_FRAME = 8

/**
 * How many steps `elapsedMs` of real time is worth. Paused, none. `speed`
 * scales time, so slow motion at 0.25 runs everything at a quarter speed.
 */
export function stepsFor(
  clock: StepClock,
  elapsedMs: number,
  { paused = false, speed = 1 }: { paused?: boolean; speed?: number } = {},
): { steps: number; clock: StepClock } {
  if (paused) return { steps: 0, clock }
  let carry = clock.carry + Math.max(0, elapsedMs) * speed
  let steps = Math.floor(carry / STEP_MS)
  carry -= steps * STEP_MS
  if (steps > MAX_STEPS_PER_FRAME) {
    steps = MAX_STEPS_PER_FRAME
    carry = 0
  }
  return { steps, clock: { carry } }
}
