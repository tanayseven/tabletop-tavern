import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  emptyGame,
  other,
  play,
  POINT_COUNT,
  type Game,
  type Stone,
} from './game'

/**
 * Gomoku as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup flow is the same as at one device, except the host's device flips
 * the coin: whoever it picks chooses a colour. Black always moves first,
 * whoever chose it. A computer that wins the toss takes Black, as it does at
 * one device. Every round after that keeps the same colours, as Play Again
 * does locally.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a colour. */
  tossWinner: number
  /** Each player's colour, once the toss winner has chosen. */
  colours: readonly [Stone, Stone] | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'colour'; colour: Stone }
  | { type: 'place'; index: number }
  | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'colour' && (a.colour === 'black' || a.colour === 'white')) {
    return { type: 'colour', colour: a.colour }
  }
  if (
    a.type === 'place' &&
    Number.isInteger(a.index) &&
    (a.index as number) >= 0 &&
    (a.index as number) < POINT_COUNT
  ) {
    return { type: 'place', index: a.index as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `colour`. */
export function playerWith(state: OnlineState, colour: Stone): number {
  return state.colours?.[0] === colour ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return state.game.status.kind !== 'in-progress'
}

export const gomoku: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: emptyGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      colours: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.colours) return [state.tossWinner]
    // Either player may start the next round.
    if (isOver(state)) return [0, 1]
    return [playerWith(state, state.game.turn)]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'colour') {
      if (state.colours || player !== state.tossWinner) return null
      const colours: [Stone, Stone] =
        player === 0
          ? [action.colour, other(action.colour)]
          : [other(action.colour), action.colour]
      return { ...state, colours, game: emptyGame() }
    }

    if (!state.colours) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: emptyGame() }
    }

    if (playerWith(state, state.game.turn) !== player) return null
    const game = play(state.game, action.index)
    if (game === state.game) return null

    let { wins, draws } = state
    if (game.status.kind === 'won') {
      const winner = playerWith(state, game.status.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (game.status.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // The stronger side, as at one device.
      if (!state.colours) return { type: 'colour', colour: 'black' }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      return {
        type: 'place',
        index: chooseMove(state.game, state.game.turn, difficulty, rng),
      }
    },
  },
}
