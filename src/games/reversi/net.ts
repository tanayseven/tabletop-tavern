import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  newGame,
  other,
  play,
  SQUARES,
  status,
  type Game,
  type Side,
} from './game'

/**
 * Reversi as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup flow is the same as at one device, except the host's device flips
 * the coin: whoever it picks chooses Dark or Light, and Dark always moves
 * first. Every round after that keeps the same sides, as Play Again does
 * locally. Passing is never an action: the rules hand the turn straight back
 * when the other side has no move, and the view says so.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a side. */
  tossWinner: number
  /** Each player's side, once the toss winner has chosen. */
  sides: readonly [Side, Side] | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'side'; side: Side }
  | { type: 'place'; square: number }
  | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'dark' || a.side === 'light')) {
    return { type: 'side', side: a.side }
  }
  if (
    a.type === 'place' &&
    Number.isInteger(a.square) &&
    (a.square as number) >= 0 &&
    (a.square as number) < SQUARES
  ) {
    return { type: 'place', square: a.square as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `side`. */
export function playerWith(state: OnlineState, side: Side): number {
  return state.sides?.[0] === side ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return status(state.game).kind !== 'in-progress'
}

export const reversi: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      sides: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.sides) return [state.tossWinner]
    // Either player may start the next round.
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

    if (isOver(state)) return null
    if (playerWith(state, state.game.turn) !== player) return null
    const game = play(state.game, action.square)
    if (game === state.game) return null

    const result = status(game)
    let { wins, draws } = state
    if (result.kind === 'over') {
      if (result.winner === null) {
        draws += 1
      } else {
        const winner = playerWith(state, result.winner)
        wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
      }
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden in Reversi.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'dark' : 'light' }
      }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      return {
        type: 'place',
        square: chooseMove(state.game, difficulty, rng),
      }
    },
  },
}
