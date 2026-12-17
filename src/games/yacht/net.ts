import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { decide, DIFFICULTIES } from './ai'
import {
  BOX_IDS,
  choose,
  DICE,
  isOver,
  MAX_PLAYERS,
  newGame,
  playAgain,
  roll,
  rollFaces,
  setHolds,
  toggleHold,
  type Box,
  type Game,
  type PlayerCount,
} from './game'

/**
 * Yacht as the host runs it online, for one to four players: the same seats
 * as at one device, numbered in the order they sat down. As locally there is
 * no toss, so the first seat starts and Play Again passes the first turn to
 * the next seat. Every die is rolled on the host with its random stream, and
 * the whole table is public.
 */

export interface OnlineState {
  game: Game
}

export type Action =
  | { type: 'roll' }
  | { type: 'toggle'; die: number }
  /** Sets every hold at once, as the computer does. */
  | { type: 'hold'; held: boolean[] }
  | { type: 'score'; box: Box }
  | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  switch (a.type) {
    case 'roll':
    case 'again':
      return { type: a.type }
    case 'toggle':
      return Number.isInteger(a.die) &&
        (a.die as number) >= 0 &&
        (a.die as number) < DICE
        ? { type: 'toggle', die: a.die as number }
        : null
    case 'hold':
      return Array.isArray(a.held) &&
        a.held.length === DICE &&
        a.held.every((h) => typeof h === 'boolean')
        ? { type: 'hold', held: a.held as boolean[] }
        : null
    case 'score':
      return BOX_IDS.includes(a.box as Box)
        ? { type: 'score', box: a.box as Box }
        : null
    default:
      return null
  }
}

function players(state: OnlineState): number[] {
  return state.game.sheets.map((_, seat) => seat)
}

export const yacht: NetGame<OnlineState, OnlineState> = {
  seats: { min: 1, max: MAX_PLAYERS },

  init(count: number): OnlineState {
    return { game: newGame(count as PlayerCount) }
  },

  toAct(state) {
    // Anyone at the table may start the next game.
    if (isOver(state.game)) return players(state)
    return [state.game.turn]
  },

  apply(state, player, raw, rng: Rng) {
    const action = parse(raw)
    if (!action) return null
    const game = state.game

    if (action.type === 'again') {
      if (!isOver(game)) return null
      return { game: playAgain(game) }
    }
    if (isOver(game) || player !== game.turn) return null

    let next: Game
    switch (action.type) {
      case 'roll':
        next = roll(game, rollFaces(rng))
        break
      case 'toggle':
        next = toggleHold(game, action.die)
        break
      case 'hold':
        next = setHolds(game, action.held)
        break
      case 'score':
        next = choose(game, action.box)
        break
    }
    return next === game ? null : { game: next }
  },

  // Nothing is hidden in Yacht: every roll and every sheet is public.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    // One visible step at a time, as the local screen plays a computer seat:
    // the opening roll, then a box scored, or a change of holds followed on
    // the next step by the roll itself.
    choose(state, _player, difficulty, rng) {
      const game = state.game
      // Starting the next game is the people's call, not the computer's.
      if (isOver(game)) return null
      if (game.rolls === 0) return { type: 'roll' }
      const decision = decide(game, difficulty, rng)
      if (decision.kind === 'score') return { type: 'score', box: decision.box }
      const changed = decision.hold.some((h, i) => h !== game.held[i])
      return changed
        ? { type: 'hold', held: [...decision.hold] }
        : { type: 'roll' }
    },
  },
}
