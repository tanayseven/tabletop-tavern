import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  newGame,
  other,
  pieceOf,
  play,
  PROMOTION_PIECES,
  status,
  type Game,
  type Move,
  type PromotionPiece,
  type Side,
} from './game'

/**
 * Chess as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup is the same as at one device, except the host's device flips the
 * coin: whoever it picks chooses a side, and Light moves first whoever holds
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
  | { type: 'move'; from: number; to: number; promotion?: PromotionPiece }
  | { type: 'again' }

const isSquare = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < 64

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'light' || a.side === 'dark')) {
    return { type: 'side', side: a.side }
  }
  if (a.type === 'move' && isSquare(a.from) && isSquare(a.to)) {
    if (a.promotion === undefined) {
      return { type: 'move', from: a.from, to: a.to }
    }
    if (PROMOTION_PIECES.includes(a.promotion as PromotionPiece)) {
      return {
        type: 'move',
        from: a.from,
        to: a.to,
        promotion: a.promotion as PromotionPiece,
      }
    }
    return null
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

/**
 * The game with every piece swapped back for the rules' own shared piece
 * objects. The rules compare pieces by reference, and a game that has crossed
 * the network as JSON has lost that, so a guest revives the view before
 * asking the rules anything about it.
 */
export function revive(game: Game): Game {
  const board = game.position.board.map((square) =>
    square ? pieceOf(square.side, square.type) : null,
  )
  return { ...game, position: { ...game.position, board } }
}

export const chess: NetGame<OnlineState, OnlineState> = {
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
    return [playerWith(state, state.game.position.turn)]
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

    if (playerWith(state, state.game.position.turn) !== player) return null
    const move: Move = action.promotion
      ? { from: action.from, to: action.to, promotion: action.promotion }
      : { from: action.from, to: action.to }
    const game = play(state.game, move)
    if (game === state.game) return null
    return { ...state, game }
  },

  // Nothing is hidden in chess.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'light' : 'dark' }
      }
      // Starting the next game is the people's call, not the computer's.
      if (isOver(state)) return null
      const move = chooseMove(state.game, difficulty, rng)
      return { type: 'move', ...move }
    },
  },
}
