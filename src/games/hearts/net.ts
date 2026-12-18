import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { choosePass, computerPlay, DIFFICULTIES } from './ai'
import { DECK, type Card } from './cards'
import {
  collectTrick,
  legalCards,
  newGame,
  nextHand,
  passCards,
  passDirection,
  passTarget,
  playCard,
  pointsTaken,
  receivedBy,
  SEATS,
  winners,
  type FinishedTrick,
  type Game,
  type PassDirection,
  type Phase,
  type Play,
  type Seat,
  type Target,
} from './game'
import { LENGTHS } from './setup'

/**
 * Hearts as the host runs it online. Players 0 to 3 are the four seats,
 * clockwise, exactly as the local game numbers them; the host fills any seat
 * nobody takes with a computer player in the lobby.
 *
 * Everyone chooses their three cards at once, and nobody's choice is applied
 * (or seen) until all four are in. A finished trick is collected as soon as
 * its fourth card lands, since the host has no timer to leave it on show; the
 * view carries it as `shown` until the next card is led, so every screen can
 * still say who took it.
 */

export interface OnlineState {
  game: Game
  /** Each seat's three cards while passing; null until it has chosen. */
  picks: readonly (readonly Card[] | null)[]
}

export type Action =
  | { type: 'pass'; cards: Card[] }
  | { type: 'play'; card: Card }
  | { type: 'next' }
  | { type: 'again' }

/** One player's view of the table: their own hand and nobody else's. */
export interface HeartsView {
  target: Target
  handNumber: number
  phase: Phase
  totals: readonly number[]
  /** How many cards each seat holds. */
  counts: number[]
  /** Points each seat has taken in tricks this hand. */
  points: number[]
  trick: readonly Play[]
  /** The last finished trick, while nothing has been led since. */
  shown: FinishedTrick | null
  trickNumber: number
  turn: Seat
  heartsBroken: boolean
  direction: PassDirection
  /** Who has chosen their three cards, while passing. */
  chosen: boolean[]
  /** Your cards; null for a watcher. */
  hand: Card[] | null
  /** The cards you may play now; empty unless it's your turn. */
  legal: Card[]
  /** The three cards you chose to pass this hand, once chosen. */
  passing: Card[] | null
  /** The three cards passed to you, while the first trick is in play. */
  received: { from: Seat; cards: readonly Card[] } | null
  handScores: readonly number[] | null
  moon: Seat | null
  winners: Seat[]
}

const NO_PICKS: readonly null[] = [null, null, null, null]

const CARDS: ReadonlySet<string> = new Set(DECK)

function isCard(value: unknown): value is Card {
  return typeof value === 'string' && CARDS.has(value)
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'pass') {
    const cards = a.cards
    if (!Array.isArray(cards) || cards.length !== 3 || !cards.every(isCard)) {
      return null
    }
    return { type: 'pass', cards: [...cards] }
  }
  if (a.type === 'play' && isCard(a.card)) return { type: 'play', card: a.card }
  if (a.type === 'next') return { type: 'next' }
  if (a.type === 'again') return { type: 'again' }
  return null
}

function asSeat(player: number): Seat | null {
  return Number.isInteger(player) && player >= 0 && player < 4
    ? (player as Seat)
    : null
}

/** A play, with the trick collected at once if it was the fourth card. */
function play(game: Game, card: Card): Game {
  const next = playCard(game, card)
  return next.phase === 'trick-complete' ? collectTrick(next) : next
}

export const TARGET_OPTION = {
  id: 'target',
  label: 'Length',
  choices: LENGTHS.map((length) => ({
    id: String(length.target),
    label: length.label,
  })),
} as const

function targetFrom(value: string | undefined): Target {
  return value === '50' ? 50 : 100
}

export const hearts: NetGame<OnlineState, HeartsView> = {
  seats: { min: 4, max: 4 },
  options: [TARGET_OPTION],

  init(_players, rng, options) {
    return { game: newGame(targetFrom(options.target), rng), picks: NO_PICKS }
  },

  toAct({ game, picks }) {
    switch (game.phase) {
      case 'passing':
        return SEATS.filter((seat) => picks[seat] === null)
      case 'playing':
        return [game.turn]
      case 'trick-complete':
        return []
      // Anyone at the table may deal the next hand or start again.
      case 'hand-over':
      case 'game-over':
        return [...SEATS]
    }
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    const seat = asSeat(player)
    if (!action || seat === null) return null
    const { game, picks } = state

    switch (action.type) {
      case 'pass': {
        if (game.phase !== 'passing' || picks[seat] !== null) return null
        const hand = game.hands[seat]
        if (
          new Set(action.cards).size !== 3 ||
          !action.cards.every((card) => hand.includes(card))
        ) {
          return null
        }
        const next = picks.map((p, s) => (s === seat ? action.cards : p))
        if (next.some((p) => p === null)) return { game, picks: next }
        return {
          game: passCards(game, next as Card[][]),
          picks: NO_PICKS,
        }
      }
      case 'play': {
        if (game.phase !== 'playing' || game.turn !== seat) return null
        if (!legalCards(game).includes(action.card)) return null
        return { game: play(game, action.card), picks }
      }
      case 'next':
        if (game.phase !== 'hand-over') return null
        return { game: nextHand(game, rng), picks: NO_PICKS }
      case 'again':
        if (game.phase !== 'game-over') return null
        return { game: newGame(game.target, rng), picks: NO_PICKS }
    }
  },

  view({ game, picks }, player) {
    const seat = player === null ? null : asSeat(player)
    const mine = seat === null ? null : game.hands[seat]
    const passing =
      seat === null
        ? null
        : game.phase === 'passing'
          ? (picks[seat] ?? null)
          : (game.passed?.[seat] ?? null)
    return {
      target: game.target,
      handNumber: game.handNumber,
      phase: game.phase,
      totals: [...game.totals],
      counts: game.hands.map((hand) => hand.length),
      points: pointsTaken(game),
      trick: [...game.trick],
      shown:
        game.trick.length === 0 && game.trickNumber > 0 ? game.lastTrick : null,
      trickNumber: game.trickNumber,
      turn: game.turn,
      heartsBroken: game.heartsBroken,
      direction: passDirection(game.handNumber),
      chosen: SEATS.map((s) => picks[s] !== null),
      hand: mine ? [...mine] : null,
      legal:
        seat !== null && game.phase === 'playing' && game.turn === seat
          ? legalCards(game)
          : [],
      passing: passing ? [...passing] : null,
      received:
        seat !== null && game.trickNumber === 0 ? receivedBy(game, seat) : null,
      handScores: game.handScores,
      moon: game.moon,
      winners: winners(game),
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose({ game }, player, difficulty, rng: Rng) {
      const seat = asSeat(player)
      if (seat === null) return null
      if (game.phase === 'passing') {
        return {
          type: 'pass',
          cards: choosePass(game.hands[seat], difficulty, rng),
        }
      }
      if (game.phase === 'playing' && game.turn === seat) {
        return { type: 'play', card: computerPlay(game, difficulty, rng) }
      }
      // Dealing on or starting again is the people's call.
      return null
    },
  },
}

/** The seat `seat` passes to this hand, or null in a hand with no passing. */
export function passesTo(view: HeartsView, seat: Seat): Seat | null {
  return view.direction === 'none' ? null : passTarget(seat, view.direction)
}
