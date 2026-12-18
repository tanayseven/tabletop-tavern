import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { other, type Player } from '../shared/grid3'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  BOARD_COUNT,
  CELLS_PER_BOARD,
  emptyGame,
  matchStatus,
  play,
  type Game,
} from './game'

/**
 * Advanced Tic Tac Toe as the host runs it online. Players 0 and 1 are the two
 * seats.
 *
 * The setup flow is the same as at one device, except the host's device flips
 * the coin: whoever it picks chooses a mark, and that mark moves first. Every
 * match after that starts with the same mark, as Play Again does locally.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a mark. */
  tossWinner: number
  /** Each player's mark, once the toss winner has chosen. */
  marks: readonly [Player, Player] | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'mark'; mark: Player }
  | { type: 'place'; board: number; cell: number }
  | { type: 'again' }

const isIndex = (value: unknown, size: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < size

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'mark' && (a.mark === 'X' || a.mark === 'O')) {
    return { type: 'mark', mark: a.mark }
  }
  if (
    a.type === 'place' &&
    isIndex(a.board, BOARD_COUNT) &&
    isIndex(a.cell, CELLS_PER_BOARD)
  ) {
    return { type: 'place', board: a.board, cell: a.cell }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `mark`. */
export function playerWith(state: OnlineState, mark: Player): number {
  return state.marks?.[0] === mark ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return matchStatus(state.game).kind !== 'in-progress'
}

export const advancedTicTacToe: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: emptyGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      marks: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.marks) return [state.tossWinner]
    // Either player may start the next match.
    if (isOver(state)) return [0, 1]
    return [playerWith(state, state.game.turn)]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'mark') {
      if (state.marks || player !== state.tossWinner) return null
      const marks: [Player, Player] =
        player === 0
          ? [action.mark, other(action.mark)]
          : [other(action.mark), action.mark]
      return { ...state, marks, game: emptyGame(action.mark) }
    }

    if (!state.marks) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: emptyGame(state.game.startingPlayer) }
    }

    if (playerWith(state, state.game.turn) !== player) return null
    const game = play(state.game, { board: action.board, cell: action.cell })
    if (game === state.game) return null

    const result = matchStatus(game)
    let { wins, draws } = state
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (result.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.marks) return { type: 'mark', mark: rng() < 0.5 ? 'X' : 'O' }
      // Starting the next match is the people's call, not the computer's.
      if (isOver(state)) return null
      const move = chooseMove(state.game, state.game.turn, difficulty, rng)
      return { type: 'place', board: move.board, cell: move.cell }
    },
  },
}
