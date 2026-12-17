import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { computerLine, DIFFICULTIES, release } from './ai'
import { bowl, MAX_BOWLERS, newGame, type Delivery, type Game } from './game'
import {
  MAX_ANGLE,
  MAX_BOARD,
  runRoll,
  standingAfter,
  type PinId,
} from './lane'
import { seatName } from './setup'

/**
 * Bowling as the host runs it online: one to four bowlers, in the order they
 * sat down, each rolling their own frame in turn as at one device.
 *
 * A guest sends only the line it chose -- the start board and the aim. The
 * host adds the release wobble from its own random stream and runs the pin
 * physics, which is deterministic: the same rack, board and rolled angle
 * always knock down the same pins. So each shot record carries just those
 * three things, and every screen replays the roll itself to animate it, then
 * shows the host's result.
 */

/** One delivery, as every screen replays it. */
export interface ShotRecord {
  seq: number
  player: number
  /** The pins up when the ball left the hand. */
  standing: PinId[]
  board: number
  /** The angle actually rolled, wobble included. */
  angle: number
}

export type LastDelivery = Delivery & { gutter: boolean }

export interface OnlineState {
  game: Game
  /** Bumped on every shot, so screens can tell which ones they've shown. */
  seq: number
  /** The most recent shots, oldest first. */
  shots: ShotRecord[]
  /** What the latest ball did, for the status line. */
  last: LastDelivery | null
}

/** Enough to cover a round of every seat, and then some. */
export const SHOTS_KEPT = 10

export type Action =
  { type: 'roll'; board: number; angle: number } | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'again') return { type: 'again' }
  if (
    a.type === 'roll' &&
    Number.isInteger(a.board) &&
    Math.abs(a.board as number) <= MAX_BOARD &&
    typeof a.angle === 'number' &&
    Number.isFinite(a.angle) &&
    Math.abs(a.angle) <= MAX_ANGLE
  ) {
    return { type: 'roll', board: a.board as number, angle: a.angle }
  }
  return null
}

function fresh(players: number): OnlineState {
  return {
    game: newGame(
      Array.from({ length: players }, (_, i) => seatName('person', i)),
    ),
    seq: 0,
    shots: [],
    last: null,
  }
}

export const bowling: NetGame<OnlineState, OnlineState> = {
  seats: { min: 1, max: MAX_BOWLERS },

  init(players) {
    return fresh(players)
  },

  toAct(state) {
    // Once the game is over, any bowler may start the next one.
    if (state.game.over) return state.game.bowlers.map((_, i) => i)
    return [state.game.current]
  },

  apply(state, player, raw, rng: Rng) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'again') {
      if (!state.game.over) return null
      return { ...fresh(state.game.bowlers.length), seq: state.seq }
    }

    if (state.game.over || player !== state.game.current) return null
    const standing = [...state.game.standing]
    const angle = release(action.angle, rng)
    const roll = runRoll(standing, action.board, angle)
    const { game, delivery } = bowl(state.game, standingAfter(roll))
    const seq = state.seq + 1
    const shot: ShotRecord = {
      seq,
      player,
      standing,
      board: action.board,
      angle,
    }
    return {
      game,
      seq,
      shots: [...state.shots, shot].slice(-SHOTS_KEPT),
      last: { ...delivery, gutter: roll.ball.gutter },
    }
  },

  // Nothing is hidden in bowling: everyone watches the same lane.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // Starting the next game is the people's call.
      if (state.game.over) return null
      const line = computerLine(difficulty, state.game.standing, rng)
      return { type: 'roll', board: line.board, angle: line.angle }
    },
  },
}
