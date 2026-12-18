import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseShot, DIFFICULTIES } from './ai'
import {
  canStrike,
  newMatch,
  nextBoard,
  other,
  runToRest,
  strike,
  type Colour,
  type Game,
  type Piece,
  type Seat,
  type Shot,
} from './game'

/**
 * Carrom as the host runs it online. Players 0 and 1 are the two seats, and a
 * player's number is their seat in the rules: Player 1 strikes from the
 * bottom baseline, Player 2 from the top.
 *
 * The setup is the same as at one device, except the host's device flips the
 * coin: whoever it picks chooses a colour, and White breaks the first board.
 *
 * Movement is deterministic -- fixed frames and no randomness -- so the host
 * plays each stroke out to rest at once, and every screen replays it from the
 * record kept in `shots`: the pieces as they stood and the shot struck. The
 * replay is only for show; the host's resulting position is what counts.
 */

/** One stroke, as every screen needs it to replay the movement. */
export interface ShotRecord {
  seq: number
  player: Seat
  shot: Shot
  /** Coins and the queen as they stood before the stroke. */
  pieces: readonly Piece[]
}

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a colour. */
  tossWinner: Seat
  /** False until the toss winner has chosen; `game` is a placeholder until then. */
  started: boolean
  /** The number of the latest stroke, counted across the whole match. */
  seq: number
  /** The latest strokes, oldest first, so a screen can replay what it missed. */
  shots: readonly ShotRecord[]
}

/** Strokes kept for replay: enough for a run of computer strokes. */
export const SHOTS_KEPT = 10

export type Action =
  | { type: 'colour'; colour: Colour }
  | { type: 'shot'; x: number; angle: number; power: number }
  | { type: 'next' }

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'colour' && (a.colour === 'W' || a.colour === 'B')) {
    return { type: 'colour', colour: a.colour }
  }
  if (a.type === 'shot' && finite(a.x) && finite(a.angle) && finite(a.power)) {
    return { type: 'shot', x: a.x, angle: a.angle, power: a.power }
  }
  if (a.type === 'next') return { type: 'next' }
  return null
}

/** Whether the board is finished and waiting for someone to go on. */
export function isBoardOver(state: OnlineState): boolean {
  return state.started && state.game.boardOver !== null
}

export const carrom: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newMatch(0),
      tossWinner: rng() < 0.5 ? 0 : 1,
      started: false,
      seq: 0,
      shots: [],
    }
  },

  toAct(state) {
    if (!state.started) return [state.tossWinner]
    // Either player may go on to the next board, or start a new match.
    if (isBoardOver(state)) return [0, 1]
    return [state.game.turn]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action || (player !== 0 && player !== 1)) return null

    if (action.type === 'colour') {
      if (state.started || player !== state.tossWinner) return null
      const breaker = action.colour === 'W' ? player : other(player)
      return { ...state, started: true, game: newMatch(breaker) }
    }

    if (!state.started) return null

    if (action.type === 'next') {
      const { game } = state
      if (!game.boardOver) return null
      // After the match, Play Again: the same player breaks as before.
      const next = game.matchOver
        ? newMatch(game.firstBreaker)
        : nextBoard(game)
      return { ...state, game: next, shots: [] }
    }

    const { game } = state
    if (game.turn !== player) return null
    const shot: Shot = { x: action.x, angle: action.angle, power: action.power }
    if (!canStrike(game, shot)) return null
    const seq = state.seq + 1
    const record: ShotRecord = { seq, player, shot, pieces: game.pieces }
    return {
      ...state,
      game: runToRest(strike(game, shot)),
      seq,
      shots: [...state.shots, record].slice(-SHOTS_KEPT),
    }
  },

  // Nothing is hidden in Carrom.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // The computer always takes White when it wins the toss, as locally.
      if (!state.started) return { type: 'colour', colour: 'W' }
      // Going on to the next board is the people's call, not the computer's.
      if (isBoardOver(state)) return null
      return { type: 'shot', ...chooseShot(state.game, difficulty, rng) }
    },
  },
}

/**
 * The position a record's stroke started from, ready to strike again so a
 * screen can replay the movement. `game` is the latest position, which
 * supplies everything the movement doesn't depend on.
 */
export function replayStart(game: Game, record: ShotRecord): Game {
  return strike(
    {
      ...game,
      pieces: record.pieces,
      turn: record.player,
      stroke: null,
      boardOver: null,
      matchOver: null,
    },
    record.shot,
  )
}
