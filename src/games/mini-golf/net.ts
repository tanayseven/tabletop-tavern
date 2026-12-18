import type { GameOption, NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseShot, DIFFICULTIES } from './ai'
import { holesFor, type CourseChoice, type Point } from './course'
import {
  currentPlayer,
  drawOrder,
  newGame,
  step,
  strike,
  type Game,
  type GameEvent,
} from './game'
import { launch, SIM_LIMIT, type Ball } from './physics'

/**
 * Mini Golf as the host runs it online: one to four players on one course,
 * taking turns exactly as at one device.
 *
 * A stroke is what the local screen produces -- a direction and a strength --
 * plus how many frames the player waited at the ball before striking, which
 * is where the sliding gates were when they let go. The host plays the stroke
 * out with the game's own rules to the ball's rest. The physics runs in fixed
 * frames with no randomness, so each stroke is recorded by its starting point
 * and parameters alone, and every screen replays it with the same physics to
 * animate it before showing the host's result.
 */

/** Longest a player may stand over the ball, in frames: ten minutes. */
export const MAX_WAIT = 120 * 600
/** Larger angles than this aren't something the aim controls produce. */
export const MAX_ANGLE = 1000
/** How long the computer stands over its ball: about the host's own pause. */
export const COMPUTER_WAIT = 54
/** Strokes kept for replay; enough for every player's latest. */
export const SHOTS_KEPT = 8
/** A stroke still rolling after this many frames is refused. */
const ROLL_LIMIT = SIM_LIMIT * 4

/** One stroke, as every screen needs it to replay the ball's path. */
export interface ShotRecord {
  seq: number
  player: number
  /** Index into `HOLES` of the hole it was played on. */
  holeId: number
  /** Where the ball was struck from. */
  from: Point
  /** The frame it was struck on, which places the gates. */
  frame: number
  angle: number
  power: number
  /** The stroke's number on this hole for this player. */
  stroke: number
  /** What happened when it came to rest: holed, water, picked up and so on. */
  events: GameEvent[]
}

export interface OnlineState {
  course: CourseChoice
  game: Game
  /** The number of the latest stroke; 0 before any. */
  seq: number
  shots: ShotRecord[]
}

export type Action =
  | { type: 'shot'; angle: number; power: number; wait: number }
  | { type: 'again' }

export const OPTIONS: readonly GameOption[] = [
  {
    id: 'course',
    label: 'Course',
    choices: [
      { id: 'full', label: 'Full course (9 holes)' },
      { id: 'quick', label: 'Quick round (3 holes)' },
    ],
  },
]

const finite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'again') return { type: 'again' }
  if (
    a.type === 'shot' &&
    finite(a.angle) &&
    Math.abs(a.angle) <= MAX_ANGLE &&
    finite(a.power) &&
    a.power >= 0 &&
    a.power <= 1 &&
    Number.isInteger(a.wait) &&
    (a.wait as number) >= 0 &&
    (a.wait as number) <= MAX_WAIT
  ) {
    return {
      type: 'shot',
      angle: a.angle,
      power: a.power,
      wait: a.wait as number,
    }
  }
  return null
}

/** The angle brought into -pi..pi; the ball goes the same way either way. */
function normalise(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

export function isOver(state: OnlineState): boolean {
  return state.game.phase === 'over'
}

function start(players: number, course: CourseChoice, rng: Rng): Game {
  return newGame({
    players,
    holes: holesFor(course),
    order: drawOrder(players, rng),
  })
}

/**
 * Plays a stroke to rest with the game's rules: the ball rolls, and the turn
 * moves on if it was holed or picked up. `null` if it never comes to rest.
 */
export function playStroke(
  game: Game,
  angle: number,
  power: number,
  wait: number,
): { game: Game; events: GameEvent[] } | null {
  let g = strike({ ...game, frame: game.frame + wait }, angle, power)
  if (g.phase !== 'rolling') return null
  const events: GameEvent[] = []
  for (let f = 0; f < ROLL_LIMIT && g.phase === 'rolling'; f++) {
    const result = step(g)
    g = result.game
    events.push(...result.events)
  }
  return g.phase === 'rolling' ? null : { game: g, events }
}

/** One frame of a replayed stroke: where the ball is, and whether it's done. */
export interface ReplayFrame {
  ball: Ball
  frame: number
  outcome: 'holed' | 'water' | 'stopped' | null
}

/** The ball as it leaves the club, for replaying `shot`. */
export function replayStart(shot: ShotRecord): ReplayFrame {
  return {
    ball: launch({ ...shot.from, vx: 0, vy: 0 }, shot.angle, shot.power),
    frame: shot.frame,
    outcome: null,
  }
}

export const miniGolf: NetGame<OnlineState, OnlineState> = {
  seats: { min: 1, max: 4 },
  options: OPTIONS,

  init(players, rng, options) {
    const course: CourseChoice = options.course === 'quick' ? 'quick' : 'full'
    return { course, game: start(players, course, rng), seq: 0, shots: [] }
  },

  toAct(state) {
    if (isOver(state)) return state.game.order.slice().sort((a, b) => a - b)
    return [currentPlayer(state.game)]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return {
        ...state,
        game: start(state.game.players, state.course, rng),
        shots: [],
      }
    }

    const game = state.game
    if (game.phase !== 'aim' || currentPlayer(game) !== player) return null
    const angle = normalise(action.angle)
    const played = playStroke(game, angle, action.power, action.wait)
    if (!played) return null

    const seq = state.seq + 1
    const shot: ShotRecord = {
      seq,
      player,
      holeId: game.holes[game.hole],
      from: { x: game.ball.x, y: game.ball.y },
      frame: game.frame + action.wait,
      angle,
      power: action.power,
      stroke: game.strokes + 1,
      events: played.events,
    }
    return {
      ...state,
      game: played.game,
      seq,
      shots: [...state.shots, shot].slice(-SHOTS_KEPT),
    }
  },

  // Nothing is hidden in Mini Golf.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // Starting another round is the people's call, not the computer's.
      if (isOver(state) || state.game.phase !== 'aim') return null
      const shot = chooseShot(
        state.game,
        difficulty,
        state.game.frame + COMPUTER_WAIT,
        rng,
      )
      return {
        type: 'shot',
        angle: normalise(shot.angle),
        power: shot.power,
        wait: COMPUTER_WAIT,
      }
    },
  },
}
