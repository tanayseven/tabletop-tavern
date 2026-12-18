import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import { drop, emptyGame, other, status, type Game, type Side } from './game'

/**
 * Four in a Row as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup flow is the same as at one device, except the host's device flips
 * the coin: whoever it picks chooses Solid or Ring, and that side drops first.
 * Every round after that starts with the same side, as Play Again does
 * locally.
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
  | { type: 'drop'; column: number }
  | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'solid' || a.side === 'ring')) {
    return { type: 'side', side: a.side }
  }
  if (a.type === 'drop' && Number.isInteger(a.column)) {
    // Range and fullness are the rules module's to judge.
    return { type: 'drop', column: a.column as number }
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

export const fourInARow: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: emptyGame(),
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
      return { ...state, sides, game: emptyGame(action.side) }
    }

    if (!state.sides) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: emptyGame(state.game.startingSide) }
    }

    if (playerWith(state, state.game.turn) !== player) return null
    const game = drop(state.game, action.column)
    if (game === state.game) return null

    const result = status(game)
    let { wins, draws } = state
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (result.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden in Four in a Row.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'solid' : 'ring' }
      }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      return {
        type: 'drop',
        column: chooseMove(state.game, state.game.turn, difficulty, rng),
      }
    },
  },
}
