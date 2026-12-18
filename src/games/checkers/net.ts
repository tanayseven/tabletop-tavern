import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  newGame,
  other,
  play,
  SQUARE_COUNT,
  status,
  type Game,
  type Side,
} from './game'

/**
 * Checkers as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup is the same as at one device, except the host's device flips the
 * coin: whoever it picks chooses a side, and Dark moves first whoever holds
 * it. Play Again keeps the sides, as it does locally, and the score carries
 * across games.
 *
 * A move travels whole: its start square and every landing square in order.
 * A multi-jump is picked out one landing at a time on the screen, but only
 * the finished chain is sent, which is how the rules take it too.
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
  | { type: 'move'; from: number; path: number[] }
  | { type: 'again' }

/** More landings than any legal chain on an 8x8 board could have. */
const MAX_PATH = 16

const isSquare = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) < SQUARE_COUNT

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'light' || a.side === 'dark')) {
    return { type: 'side', side: a.side }
  }
  if (
    a.type === 'move' &&
    isSquare(a.from) &&
    Array.isArray(a.path) &&
    a.path.length > 0 &&
    a.path.length <= MAX_PATH &&
    a.path.every(isSquare)
  ) {
    return { type: 'move', from: a.from, path: [...(a.path as number[])] }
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

export const checkers: NetGame<OnlineState, OnlineState> = {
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
    // The rules match a move on its start and landings; they fill in the
    // captures themselves.
    const game = play(state.game, {
      from: action.from,
      path: action.path,
      captures: [],
    })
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

  // Nothing is hidden in checkers.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'dark' : 'light' }
      }
      // Starting the next game is the people's call, not the computer's.
      if (isOver(state)) return null
      const move = chooseMove(state.game, difficulty, rng)
      return { type: 'move', from: move.from, path: [...move.path] }
    },
  },
}
