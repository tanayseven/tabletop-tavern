import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import {
  HAND_KINDS,
  newGame,
  other,
  pieceOf,
  play,
  positionMoves,
  type Game,
  type HandKind,
  type Move,
  type Side,
} from './game'
import { describeMove } from './text'

/**
 * Shogi as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup is the same as at one device, except the host's device flips the
 * coin: whoever it picks chooses a side, and Sente moves first whoever holds
 * it. Play Again keeps the sides, as it does locally.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a side. */
  tossWinner: number
  /** Each player's side, once the toss winner has chosen. */
  sides: readonly [Side, Side] | null
  /** The last move in words, written as it was played ('' before any). */
  last: string
}

/**
 * What crosses the network: the game without its list of legal moves, which
 * is long once pieces are in hand and is worked out again from the position.
 */
export type OnlineView = Omit<OnlineState, 'game'> & {
  game: Omit<Game, 'legal'>
}

export type Action =
  | { type: 'side'; side: Side }
  | { type: 'move'; from: number; to: number; promote: boolean }
  | { type: 'drop'; drop: HandKind; to: number }
  | { type: 'again' }

const isSquare = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < 81

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'sente' || a.side === 'gote')) {
    return { type: 'side', side: a.side }
  }
  if (
    a.type === 'move' &&
    isSquare(a.from) &&
    isSquare(a.to) &&
    typeof a.promote === 'boolean'
  ) {
    return { type: 'move', from: a.from, to: a.to, promote: a.promote }
  }
  if (
    a.type === 'drop' &&
    HAND_KINDS.includes(a.drop as HandKind) &&
    isSquare(a.to)
  ) {
    return { type: 'drop', drop: a.drop as HandKind, to: a.to }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The action that asks for `move`. */
export function moveAction(move: Move): Action {
  return 'drop' in move
    ? { type: 'drop', drop: move.drop, to: move.to }
    : { type: 'move', from: move.from, to: move.to, promote: move.promote }
}

/** The player holding `side`. */
export function playerWith(state: { sides: OnlineState['sides'] }, side: Side) {
  return state.sides?.[0] === side ? 0 : 1
}

export function isOver(state: { game: Pick<Game, 'status'> }): boolean {
  return state.game.status.kind !== 'in-progress'
}

/**
 * A game the rules can read again, from one that crossed the network: every
 * piece swapped back for the rules' own shared piece object (they look up how
 * a piece moves by reference), and the legal moves worked out afresh.
 */
export function revive(game: Omit<Game, 'legal'>): Game {
  const board = game.position.board.map((square) =>
    square ? pieceOf(square.side, square.kind, square.promoted) : null,
  )
  const position = { ...game.position, board }
  return {
    ...game,
    position,
    legal: game.status.kind === 'in-progress' ? positionMoves(position) : [],
  }
}

export const shogi: NetGame<OnlineState, OnlineView> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      sides: null,
      last: '',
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
      return { ...state, sides, game: newGame(), last: '' }
    }

    if (!state.sides) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: newGame(), last: '' }
    }

    if (playerWith(state, state.game.position.turn) !== player) return null
    const move: Move =
      action.type === 'drop'
        ? { drop: action.drop, to: action.to }
        : { from: action.from, to: action.to, promote: action.promote }
    const game = play(state.game, move)
    if (game === state.game) return null
    return { ...state, game, last: describeMove(state.game.position, move) }
  },

  // Nothing is hidden in shogi: both hands are on the table.
  view(state) {
    const { position, history, checks, lastMove, status } = state.game
    return {
      ...state,
      game: { position, history, checks, lastMove, status },
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'sente' : 'gote' }
      }
      // Starting the next game is the people's call, not the computer's.
      if (isOver(state)) return null
      return moveAction(chooseMove(state.game, difficulty, rng))
    },
  },
}
