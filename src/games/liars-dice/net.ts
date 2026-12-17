import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseAction, DIFFICULTIES } from './ai'
import {
  callLiar,
  canCallLiar,
  FACES,
  newGame,
  nextRound,
  openingRoll,
  placeBid,
  type Bid,
  type Face,
  type Game,
  type OpeningRoll,
  type Phase,
  type PlacedBid,
  type PlayerCount,
  type Reveal,
  type Seat,
} from './game'

/**
 * Liar's Dice as the host runs it online, for two to four players: the same
 * rules as at one device, with every seat able to be a person. Players are
 * seats, numbered from 0.
 *
 * The host's device rolls every cup, and each player is sent only their own
 * dice until a challenge shows them all. Nobody is the "person" whose last die
 * ends the game: play goes on until one player has dice left, and anyone who
 * is out watches the rest.
 *
 * At one device a challenge waits for the person to press Next round. Online
 * the next round starts at once, so a computer or an absent player can never
 * hold the table up, and the challenge stays on show as the last reveal until
 * the next one replaces it.
 */

export interface LastReveal {
  reveal: Reveal
  /** Every cup as it was when the bid was called, the lost die included. */
  dice: readonly (readonly Face[])[]
}

export interface OnlineState {
  game: Game
  /** How this game's first bidder was chosen, shown until the first reveal. */
  opening: OpeningRoll
  last: LastReveal | null
  /** Games won by each player, across Play Again. */
  wins: readonly number[]
}

/** What one player may see. Cups not yet revealed to them are `null`. */
export interface LiarsView {
  players: PlayerCount
  counts: readonly number[]
  dice: readonly (readonly Face[] | null)[]
  bid: PlacedBid | null
  latest: readonly (Bid | null)[]
  turn: Seat
  phase: Phase
  winner: Seat | null
  opening: OpeningRoll
  last: LastReveal | null
  wins: readonly number[]
}

export type Action =
  | { type: 'bid'; quantity: number; face: Face }
  | { type: 'liar' }
  | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (
    a.type === 'bid' &&
    Number.isInteger(a.quantity) &&
    FACES.includes(a.face as Face)
  ) {
    return { type: 'bid', quantity: a.quantity as number, face: a.face as Face }
  }
  if (a.type === 'liar' || a.type === 'again') return { type: a.type }
  return null
}

function fresh(players: PlayerCount, rng: Rng) {
  const opening = openingRoll(players, rng)
  const game = newGame(players, opening.first, rng, { person: null })
  return { opening, game }
}

export const liarsDice: NetGame<OnlineState, LiarsView> = {
  seats: { min: 2, max: 4 },

  init(players, rng) {
    return {
      ...fresh(players as PlayerCount, rng),
      last: null,
      wins: Array.from({ length: players }, () => 0),
    }
  },

  toAct(state) {
    const { game } = state
    // Any player may start the next game.
    if (game.phase === 'over') {
      return Array.from({ length: game.players }, (_, i) => i)
    }
    return [game.turn]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null
    const { game } = state

    if (action.type === 'again') {
      if (game.phase !== 'over') return null
      return { ...state, ...fresh(game.players, rng), last: null }
    }

    if (game.phase !== 'bidding' || player !== game.turn) return null

    if (action.type === 'bid') {
      const next = placeBid(game, {
        quantity: action.quantity,
        face: action.face,
      })
      return next === game ? null : { ...state, game: next }
    }

    if (!canCallLiar(game)) return null
    const called = callLiar(game)
    const last: LastReveal = {
      reveal: called.reveal!,
      dice: called.dice.slice(0, game.players),
    }
    if (called.phase === 'over') {
      const wins = state.wins.map((count, seat) =>
        seat === called.winner ? count + 1 : count,
      )
      return { ...state, game: called, last, wins }
    }
    return { ...state, game: nextRound(called, rng), last }
  },

  view(state, player) {
    const { game } = state
    const over = game.phase === 'over'
    return {
      players: game.players,
      counts: game.counts.slice(0, game.players),
      dice: game.dice.slice(0, game.players).map((hand, seat) =>
        // Your own cup, or every cup once the game has ended on a reveal.
        over || seat === player ? hand : null,
      ),
      bid: game.bid,
      latest: game.latest.slice(0, game.players),
      turn: game.turn,
      phase: game.phase,
      winner: game.winner,
      opening: state.opening,
      last: state.last,
      wins: state.wins,
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty, rng) {
      const { game } = state
      // Starting the next game is the people's call, not the computer's.
      if (game.phase !== 'bidding' || game.turn !== player) return null
      const action = chooseAction(game, difficulty, rng)
      return action.kind === 'liar'
        ? { type: 'liar' }
        : { type: 'bid', quantity: action.bid.quantity, face: action.bid.face }
    },
  },
}
