import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import { newGame, other, play, POINTS, type Game, type Side } from './game'

/**
 * Xiangqi as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup is the same as at one device, except the host's device flips the
 * coin: whoever it picks chooses a side, and Red moves first whoever holds
 * it. Play Again keeps the sides, as it does locally.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a side. */
  tossWinner: number
  /** Each player's side, once the toss winner has chosen. */
  sides: readonly [Side, Side] | null
}

export type Action =
  | { type: 'side'; side: Side }
  | { type: 'move'; from: number; to: number }
  | { type: 'again' }

const isPoint = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) < POINTS

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'red' || a.side === 'black')) {
    return { type: 'side', side: a.side }
  }
  if (a.type === 'move' && isPoint(a.from) && isPoint(a.to)) {
    return { type: 'move', from: a.from, to: a.to }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `side`. */
export function playerWith(state: OnlineState, side: Side): number {
  return state.sides?.[0] === side ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return state.game.status.kind !== 'in-progress'
}

export const xiangqi: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      sides: null,
    }
  },

  toAct(state) {
    if (!state.sides) return [state.tossWinner]
    // Either player may start the next game.
    if (isOver(state)) return [0, 1]
    return [playerWith(state, state.game.turn)]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'side') {
      if (state.sides || player !== state.tossWinner) return null
      const sides: [Side, Side] =
        player === 0
          ? [action.side, other(action.side)]
          : [other(action.side), action.side]
      return { ...state, sides, game: newGame() }
    }

    if (!state.sides) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: newGame() }
    }

    if (playerWith(state, state.game.turn) !== player) return null
    const game = play(state.game, { from: action.from, to: action.to })
    if (game === state.game) return null
    return { ...state, game }
  },

  // Nothing is hidden in xiangqi.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'red' : 'black' }
      }
      // Starting the next game is the people's call, not the computer's.
      if (isOver(state)) return null
      const move = chooseMove(state.game, difficulty, rng)
      return { type: 'move', from: move.from, to: move.to }
    },
  },
}
