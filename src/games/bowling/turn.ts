import type { Rng } from '../shared/difficulty'
import { release, type Line } from './ai'
import { bowl, newGame, type Delivery, type Game } from './game'
import {
  clampAngle,
  clampBoard,
  MAX_ANGLE,
  newRoll,
  standingAfter,
  stepRoll,
  type Roll,
} from './lane'
import type { AimStyle } from './setup'

/**
 * What happens at the lane from one tick to the next: lining up, aiming,
 * the computer taking its turn, the ball rolling, the result on show. Pure,
 * like the rules beneath it, so the whole turn cycle is testable without a
 * screen or a clock; the component only decides how many ticks have passed.
 *
 *   position → (aiming) → rolling → result → next turn
 *   thinking → computer → rolling → result → next turn
 *
 * `thinking` waits for the component to work out the computer's line, which
 * it does only after the screen has drawn the new rack.
 */
export type Phase =
  | 'position'
  | 'aiming'
  | 'thinking'
  | 'computer'
  | 'rolling'
  | 'result'
  | 'over'

/** A full sweep, left to right and back, every two seconds. */
export const SWEEP_TICKS = 240
/** The computer's line shows for half a second before it rolls. */
export const COMPUTER_TICKS = 60
/** How long a result stays up before the next ball. */
export const RESULT_TICKS = 100
/** Step-by-step aiming moves this many degrees a press. */
export const AIM_STEP = 0.5

export interface Lane {
  readonly game: Game
  /** Per seat: is it a computer. */
  readonly computer: readonly boolean[]
  readonly phase: Phase
  /** The ball's start, in boards from centre. */
  readonly board: number
  /** The aim, in degrees; positive is to the right. */
  readonly angle: number
  /** Ticks into the current phase's wait or sweep. */
  readonly ticks: number
  /** The ball in flight, and kept through the result so the pins still show. */
  readonly roll: Roll | null
  /** The last delivery, while its result is up. */
  readonly last: (Delivery & { gutter: boolean }) | null
}

/** Starts the current bowler's next ball: back to the centre, aimed straight. */
function nextBall(lane: Lane, game: Game): Lane {
  const phase: Phase = game.over
    ? 'over'
    : lane.computer[game.current]
      ? 'thinking'
      : 'position'
  return { ...lane, game, phase, board: 0, angle: 0, ticks: 0, roll: null }
}

export function newLane(
  names: readonly string[],
  computer: readonly boolean[],
): Lane {
  const lane: Lane = {
    game: newGame(names),
    computer,
    phase: 'position',
    board: 0,
    angle: 0,
    ticks: 0,
    roll: null,
    last: null,
  }
  return nextBall(lane, lane.game)
}

/** A person is up and the ball is in their hand. */
export function canControl(lane: Lane): boolean {
  return lane.phase === 'position' || lane.phase === 'aiming'
}

/** One board left or right. Only before the sweep starts. */
export function moveBall(lane: Lane, step: number): Lane {
  if (lane.phase !== 'position') return lane
  const board = clampBoard(lane.board + step)
  return board === lane.board ? lane : { ...lane, board }
}

/** Half a degree left or right, in the step-by-step style only. */
export function aimBy(lane: Lane, step: number, style: AimStyle): Lane {
  if (lane.phase !== 'position' || style !== 'step') return lane
  const angle = clampAngle(Math.round((lane.angle + step) * 2) / 2)
  return angle === lane.angle ? lane : { ...lane, angle }
}

function launch(lane: Lane, rng: Rng): Lane {
  const actual = release(lane.angle, rng)
  return {
    ...lane,
    phase: 'rolling',
    ticks: 0,
    roll: newRoll(lane.game.standing, lane.board, actual),
    last: null,
  }
}

/**
 * Roll. In the sweeping style the first press sets the aim swinging and the
 * second releases along it; step by step, one press releases.
 */
export function pressRoll(lane: Lane, style: AimStyle, rng: Rng): Lane {
  if (lane.phase === 'aiming') return launch(lane, rng)
  if (lane.phase !== 'position') return lane
  if (style === 'sweep') return { ...lane, phase: 'aiming', ticks: 0 }
  return launch(lane, rng)
}

/** The computer has chosen its line: the ball moves to it and the aim shows. */
export function planned(lane: Lane, line: Line): Lane {
  if (lane.phase !== 'thinking') return lane
  return {
    ...lane,
    phase: 'computer',
    board: line.board,
    angle: line.angle,
    ticks: 0,
  }
}

/** The lane one fixed tick later. */
export function tick(lane: Lane, rng: Rng): Lane {
  switch (lane.phase) {
    case 'aiming': {
      const ticks = lane.ticks + 1
      const angle = MAX_ANGLE * Math.sin((2 * Math.PI * ticks) / SWEEP_TICKS)
      return { ...lane, ticks, angle }
    }
    case 'computer':
      return lane.ticks + 1 >= COMPUTER_TICKS
        ? launch(lane, rng)
        : { ...lane, ticks: lane.ticks + 1 }
    case 'rolling': {
      const roll = stepRoll(lane.roll!)
      if (!roll.done) return { ...lane, roll }
      const { game, delivery } = bowl(lane.game, standingAfter(roll))
      // The game moves on now, so the sheet updates with the result; the
      // lane keeps showing this roll until the result has been read.
      return {
        ...lane,
        game,
        roll,
        phase: 'result',
        ticks: 0,
        last: { ...delivery, gutter: roll.ball.gutter },
      }
    }
    case 'result':
      return lane.ticks + 1 >= RESULT_TICKS
        ? nextBall(lane, lane.game)
        : { ...lane, ticks: lane.ticks + 1 }
    default:
      return lane
  }
}

/** Plays ticks until `done` says stop, or `limit` ticks have passed. */
export function runUntil(
  lane: Lane,
  rng: Rng,
  done: (lane: Lane) => boolean,
  limit = 10_000,
): Lane {
  let next = lane
  for (let i = 0; i < limit && !done(next); i++) next = tick(next, rng)
  return next
}
