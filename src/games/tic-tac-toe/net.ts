import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  currentPlayer,
  emptyBoard,
  other,
  place,
  status,
  type Board,
  type Player,
} from './board'

/**
 * Tic Tac Toe as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup flow is the same as at one device, except the host's device flips
 * the coin: whoever it picks chooses a mark, and that mark moves first. Every
 * round after that starts the same way, as Play Again does locally.
 */

export interface OnlineState {
  board: Board
  /** The player the coin picked to choose a mark. */
  tossWinner: number
  /** Each player's mark, once the toss winner has chosen. */
  marks: readonly [Player, Player] | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'mark'; mark: Player }
  | { type: 'place'; index: number }
  | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'mark' && (a.mark === 'X' || a.mark === 'O')) {
    return { type: 'mark', mark: a.mark }
  }
  if (
    a.type === 'place' &&
    Number.isInteger(a.index) &&
    (a.index as number) >= 0 &&
    (a.index as number) < 9
  ) {
    return { type: 'place', index: a.index as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `mark`. */
export function playerWith(state: OnlineState, mark: Player): number {
  return state.marks?.[0] === mark ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return status(state.board).kind !== 'in-progress'
}

export const ticTacToe: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      board: emptyBoard(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      marks: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.marks) return [state.tossWinner]
    // Either player may start the next round.
    if (isOver(state)) return [0, 1]
    return [playerWith(state, currentPlayer(state.board))]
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
      return { ...state, marks, board: emptyBoard(action.mark) }
    }

    if (!state.marks) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, board: emptyBoard(state.board.startingPlayer) }
    }

    const mark = currentPlayer(state.board)
    if (playerWith(state, mark) !== player) return null
    const board = place(state.board, action.index, mark)
    if (board === state.board) return null

    const result = status(board)
    let { wins, draws } = state
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (result.kind === 'draw') {
      draws += 1
    }
    return { ...state, board, wins, draws }
  },

  // Nothing is hidden in Tic Tac Toe.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty, rng) {
      if (!state.marks) return { type: 'mark', mark: rng() < 0.5 ? 'X' : 'O' }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      const mark = currentPlayer(state.board)
      return {
        type: 'place',
        index: chooseMove(state.board, mark, difficulty, rng),
      }
    },
  },
}
