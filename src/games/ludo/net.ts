import type { NetGame } from '../../lib/net/protocol'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseToken, DIFFICULTIES, type LudoDifficulty } from './ai'
import {
  move,
  movableTokens,
  newGame,
  openingRoll,
  phaseOf,
  roll,
  rollDie,
  SEATS_FOR,
  type Game,
  type OpeningRoll,
  type PlayerCount,
  type Seat,
} from './game'

/**
 * Ludo as the host runs it online. Two to four players sit in the corners the
 * local game uses for that many (two sit opposite each other), player 0 in the
 * first of them. The host's device rolls every die, the opening roll included,
 * and nothing is hidden: everyone sees the whole board and every roll.
 */

export interface OnlineState {
  game: Game
  /** Who went first this round, and the rolls that decided it. */
  opening: OpeningRoll
  /** Wins per player, for as long as the room keeps playing. */
  wins: readonly number[]
}

export type Action =
  { type: 'roll' } | { type: 'move'; token: number } | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'roll' || a.type === 'again') return { type: a.type }
  if (
    a.type === 'move' &&
    Number.isInteger(a.token) &&
    (a.token as number) >= 0 &&
    (a.token as number) < 4
  ) {
    return { type: 'move', token: a.token as number }
  }
  return null
}

/** The corner each player sits in. */
export function seatOf(state: OnlineState, player: number): Seat {
  return state.game.active[player]
}

/** The player sitting in a corner. */
export function playerAt(state: OnlineState, seat: Seat): number {
  return state.game.active.indexOf(seat)
}

function round(active: readonly Seat[], rng: Rng) {
  const opening = openingRoll(active, rng)
  return { opening, game: newGame(active, opening.first) }
}

/** The lobby offers every shared level; this game has three. */
function level(difficulty: Difficulty): LudoDifficulty {
  return difficulty === 'very-easy' ? 'easy' : difficulty
}

export const ludo: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 4 },

  init(players, rng) {
    const active = SEATS_FOR[players as PlayerCount]
    return { ...round(active, rng), wins: active.map(() => 0) }
  },

  toAct(state) {
    // Either player may start the next round.
    if (phaseOf(state.game) === 'over')
      return state.game.active.map((_, p) => p)
    return [playerAt(state, state.game.turn)]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null
    const { game } = state
    const phase = phaseOf(game)

    if (action.type === 'again') {
      if (phase !== 'over') return null
      return { ...state, ...round(game.active, rng) }
    }

    if (phase === 'over' || seatOf(state, player) !== game.turn) return null

    if (action.type === 'roll') {
      if (phase !== 'roll') return null
      return { ...state, game: roll(game, rollDie(rng)) }
    }

    const next = move(game, action.token)
    if (next === game) return null
    if (next.winner === null) return { ...state, game: next }
    const wins = [...state.wins]
    wins[playerAt(state, next.winner)] += 1
    return { ...state, game: next, wins }
  },

  // Nothing is hidden in Ludo.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      const { game } = state
      // Starting the next round is the people's call, not the computer's.
      if (phaseOf(game) === 'over') return null
      if (phaseOf(game) === 'roll') return { type: 'roll' }
      if (movableTokens(game).length === 0) return null
      return {
        type: 'move',
        token: chooseToken(game, level(difficulty), rng),
      }
    },
  },
}
