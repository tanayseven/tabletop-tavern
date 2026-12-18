import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseCard, DIFFICULTIES } from './ai'
import {
  deal,
  isOver,
  newGame,
  resolve,
  turnCard,
  type Game,
  type LastPair,
  type Seat,
  type Size,
} from './game'

/**
 * Memory Match as the host runs it online: one player alone, or two taking
 * turns, on the Small or Large board the host picks in the lobby. The host's
 * device flips for who starts; Play Again deals afresh with the same starter,
 * as at one device.
 *
 * At one device a mismatched pair stays face up for a moment and then turns
 * back. Online there are no timers, so it stays face up until the next player
 * turns a card: that first card turns the pair back and then turns over.
 *
 * Only the host's state holds the layout. A view carries a card's symbol only
 * while it is face up or claimed, for everyone alike.
 */

export interface OnlineState {
  game: Game
  starter: Seat
}

export interface CardView {
  /** The symbol (an index into FACES), or `null` while face down. */
  face: number | null
  owner: Seat | null
  up: boolean
}

export interface OnlineView {
  size: Size
  players: 1 | 2
  cards: CardView[]
  turn: Seat
  /** A mismatched pair is showing; the next card turned clears it. */
  pending: boolean
  scores: readonly [number, number]
  turns: number
  last: LastPair | null
  over: boolean
}

export type Action = { type: 'turn'; index: number } | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'turn' && Number.isInteger(a.index)) {
    return { type: 'turn', index: a.index as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** Who moves next: after a mismatch, whoever the turn passes to. */
export function mover(game: Game): Seat {
  return game.pending ? resolve(game).turn : game.turn
}

export const memoryMatch: NetGame<OnlineState, OnlineView> = {
  seats: { min: 1, max: 2 },
  options: [
    {
      id: 'size',
      label: 'Board',
      choices: [
        { id: '4', label: 'Small: 4×4 grid, 8 pairs' },
        { id: '6', label: 'Large: 6×6 grid, 18 pairs' },
      ],
    },
  ],

  init(players, rng, options) {
    const size: Size = options.size === '6' ? 6 : 4
    const count = players === 1 ? 1 : 2
    const starter: Seat = count === 2 && rng() >= 0.5 ? 1 : 0
    return { game: newGame(deal(size, rng), count, starter), starter }
  },

  toAct(state) {
    const { game } = state
    if (isOver(game)) return game.players === 1 ? [0] : [0, 1]
    return [mover(game)]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null
    const { game } = state

    if (action.type === 'again') {
      if (!isOver(game)) return null
      return {
        ...state,
        game: newGame(deal(game.size, rng), game.players, state.starter),
      }
    }

    const ready = resolve(game)
    if (player !== ready.turn) return null
    const next = turnCard(ready, action.index)
    if (next === ready) return null
    return { ...state, game: next }
  },

  // Everyone sees the same table: only cards face up or claimed show a face.
  view({ game }) {
    return {
      size: game.size,
      players: game.players,
      cards: game.layout.map((face, index) => {
        const owner = game.owner[index]
        const up = game.up.includes(index)
        return { face: owner !== null || up ? face : null, owner, up }
      }),
      turn: game.turn,
      pending: game.pending,
      scores: game.scores,
      turns: game.turns,
      last: game.last,
      over: isOver(game),
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng: Rng) {
      if (isOver(state.game)) return null
      // The local AI's memory reads only the log of turned cards, which every
      // player at the table saw.
      const ready = resolve(state.game)
      return { type: 'turn', index: chooseCard(ready, difficulty, rng) }
    },
  },
}
