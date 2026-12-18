import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseTurn, DIFFICULTIES } from './ai'
import {
  act,
  newGame,
  other,
  POINT_COUNT,
  type Action,
  type Game,
  type Side,
} from './game'

/**
 * Nine Men's Morris as the host runs it online. Players 0 and 1 are the two
 * seats, in the order they sat down.
 *
 * The setup flow is the one-device flow with the host's device flipping the
 * coin: whoever it picks chooses Light or Dark, and Light always places
 * first. Every step of a turn is its own action -- a placement or move, then,
 * if it closed a mill, the removal -- exactly as the rules module models it.
 * Play Again keeps the sides, as it does at one device.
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

export type OnlineAction =
  | { type: 'side'; side: Side }
  | { type: 'step'; step: Action }
  | { type: 'again' }

function isPoint(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) < POINT_COUNT
  )
}

function parseStep(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const s = value as Record<string, unknown>
  if (s.kind === 'place' && isPoint(s.to)) return { kind: 'place', to: s.to }
  if (s.kind === 'move' && isPoint(s.from) && isPoint(s.to)) {
    return { kind: 'move', from: s.from, to: s.to }
  }
  if (s.kind === 'remove' && isPoint(s.at)) return { kind: 'remove', at: s.at }
  return null
}

function parse(action: unknown): OnlineAction | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'side' && (a.side === 'light' || a.side === 'dark')) {
    return { type: 'side', side: a.side }
  }
  if (a.type === 'step') {
    const step = parseStep(a.step)
    return step ? { type: 'step', step } : null
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `side`. */
export function playerWith(state: OnlineState, side: Side): number {
  return state.sides?.[0] === side ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return state.game.result.kind !== 'in-progress'
}

export const nineMensMorris: NetGame<OnlineState, OnlineState> = {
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
      return { ...state, sides }
    }

    if (!state.sides) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: newGame() }
    }

    if (isOver(state) || playerWith(state, state.game.turn) !== player) {
      return null
    }
    const game = act(state.game, action.step)
    if (game === state.game) return null

    let { wins, draws } = state
    if (game.result.kind === 'won') {
      const winner = playerWith(state, game.result.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (game.result.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden. The repetition history is the host's bookkeeping and
  // only grows the message, so it stays behind.
  view: (state) => ({ ...state, game: { ...state.game, history: null } }),

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'light' : 'dark' }
      }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      // One step at a time: while a removal is pending the chosen turn is the
      // removal alone, so a mill and its removal take two calls.
      return {
        type: 'step',
        step: chooseTurn(state.game, difficulty, rng).action,
      }
    },
  },
}
