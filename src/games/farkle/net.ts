import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { decide, DIFFICULTIES } from './ai'
import {
  bank,
  choose,
  DICE,
  newGame,
  outcome,
  roll,
  toggle,
  type Game,
  type Seat,
} from './game'

/**
 * Farkle as the host runs it online, for two players.
 *
 * The rules only know seats: seat 0 rolls first. As at one device, a coin
 * picks who chooses the order, except here the host's device flips it; that
 * player says whether they roll first or second. Every die is rolled on the
 * host with its random stream, and Play Again keeps the same order, as it
 * does locally.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose the order. */
  tossWinner: number
  /** The player in seat 0, who rolls first; null until the order is chosen. */
  first: number | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'order'; first: boolean }
  | { type: 'toggle'; index: number }
  /** `keep`, when given, replaces the current choice first (the computer). */
  | { type: 'roll'; keep?: number[] }
  | { type: 'bank'; keep?: number[] }
  | { type: 'again' }

const isDieIndex = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < DICE

function parseKeep(value: unknown): number[] | undefined | null {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > DICE) return null
  if (!value.every(isDieIndex)) return null
  if (new Set(value).size !== value.length) return null
  return value as number[]
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  switch (a.type) {
    case 'order':
      return typeof a.first === 'boolean'
        ? { type: 'order', first: a.first }
        : null
    case 'toggle':
      return isDieIndex(a.index) ? { type: 'toggle', index: a.index } : null
    case 'roll':
    case 'bank': {
      const keep = parseKeep(a.keep)
      if (keep === null) return null
      return keep ? { type: a.type, keep } : { type: a.type }
    }
    case 'again':
      return { type: 'again' }
    default:
      return null
  }
}

/** The player sitting in rules seat `seat`. */
export function playerAt(state: OnlineState, seat: Seat): number {
  const first = state.first ?? 0
  return seat === 0 ? first : 1 - first
}

export function isOver(state: OnlineState): boolean {
  return state.game.phase === 'over'
}

/** Adds the finished game's result to the running score. */
function tally(state: OnlineState, game: Game): OnlineState {
  const result = outcome(game)
  if (result.kind === 'in-progress') return { ...state, game }
  if (result.kind === 'draw') return { ...state, game, draws: state.draws + 1 }
  const winner = playerAt(state, result.winner)
  const wins: [number, number] = [...state.wins]
  wins[winner] += 1
  return { ...state, game, wins }
}

export const farkle: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      first: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (state.first === null) return [state.tossWinner]
    // Either player may start the next game.
    if (isOver(state)) return [0, 1]
    return [playerAt(state, state.game.turn)]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'order') {
      if (state.first !== null || player !== state.tossWinner) return null
      return { ...state, first: action.first ? player : 1 - player }
    }
    if (state.first === null) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: newGame() }
    }

    if (isOver(state) || playerAt(state, state.game.turn) !== player) {
      return null
    }
    const game = state.game

    if (action.type === 'toggle') {
      const next = toggle(game, action.index)
      return next === game ? null : { ...state, game: next }
    }

    let chosen = game
    if (action.keep) {
      if (game.phase !== 'choose') return null
      if (action.keep.some((i) => game.dice[i].state === 'aside')) return null
      chosen = choose(game, action.keep)
    }
    const next = action.type === 'roll' ? roll(chosen, rng) : bank(chosen)
    if (next === chosen) return null
    return tally(state, next)
  },

  // Nothing is hidden in Farkle: every roll is in front of both players.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // The computer always chooses to roll first, as it does locally.
      if (state.first === null) return { type: 'order', first: true }
      // Starting the next game is the people's call, not the computer's.
      if (isOver(state)) return null
      if (state.game.phase === 'roll') return { type: 'roll' }
      const decision = decide(state.game, difficulty, rng)
      return { type: decision.action, keep: decision.keep }
    },
  },
}
