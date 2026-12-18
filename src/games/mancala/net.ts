import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import { HOLE_COUNT, newGame, play, status, type Game, type Side } from './game'

/**
 * Mancala as the host runs it online. The first player to sit down has the
 * bottom row and the second the top, as Player 1 and Player 2 do at one
 * device; rows never change hands.
 *
 * The host's device flips the coin, and whoever it picks chooses to sow first
 * or second, as at one device. A sowing that ends in the mover's store keeps
 * the turn with them, so `toAct` simply follows the rules' turn. Play Again
 * keeps who sows first.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose the order. */
  tossWinner: number
  /** False until the toss winner has chosen to go first or second. */
  ordered: boolean
  wins: readonly [number, number]
  draws: number
}

export type OnlineAction =
  | { type: 'order'; first: boolean }
  | { type: 'sow'; hole: number }
  | { type: 'again' }

/** Player 0 has the bottom row, player 1 the top. */
export const SIDES: readonly [Side, Side] = ['bottom', 'top']

export function playerOf(side: Side): number {
  return side === 'bottom' ? 0 : 1
}

function parse(action: unknown): OnlineAction | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'order' && typeof a.first === 'boolean') {
    return { type: 'order', first: a.first }
  }
  if (
    a.type === 'sow' &&
    Number.isInteger(a.hole) &&
    (a.hole as number) >= 0 &&
    (a.hole as number) < HOLE_COUNT
  ) {
    return { type: 'sow', hole: a.hole as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

export const mancala: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      ordered: false,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.ordered) return [state.tossWinner]
    // Either player may start the next round.
    if (state.game.over) return [0, 1]
    return [playerOf(state.game.turn)]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'order') {
      if (state.ordered || player !== state.tossWinner) return null
      const first = action.first ? player : 1 - player
      return { ...state, ordered: true, game: newGame(SIDES[first]) }
    }

    if (!state.ordered) return null

    if (action.type === 'again') {
      if (!state.game.over) return null
      return { ...state, game: newGame(state.game.firstPlayer) }
    }

    if (playerOf(state.game.turn) !== player) return null
    const game = play(state.game, action.hole)
    if (game === state.game) return null

    const result = status(game)
    let { wins, draws } = state
    if (result.kind === 'won') {
      const winner = playerOf(result.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (result.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden in Mancala.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // At one device the computer always chooses to go first.
      if (!state.ordered) return { type: 'order', first: true }
      // Starting the next round is the people's call, not the computer's.
      if (state.game.over) return null
      return { type: 'sow', hole: chooseMove(state.game, difficulty, rng) }
    },
  },
}
