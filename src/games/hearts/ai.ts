import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { byRank, rankOf, suitOf, type Card, type Suit } from './cards'
import {
  contextFor,
  legalFrom,
  pointsIn,
  pointsOf,
  pointsTaken,
  QUEEN_OF_SPADES,
  SEATS,
  winningPlay,
  type Game,
  type Play,
  type Seat,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Passes and plays any card it may, at random.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Plays low when it can follow and throws high when it cannot.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Ducks under the winning card and dumps the Queen of Spades.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Counts cards, hunts the Queen and stops a moon. Strong, but beatable.',
  },
]

/**
 * Everything one seat could know at a real table: its own hand, the cards
 * played face up this hand and the points each seat has taken. Never another
 * seat's hand -- the computer players read nothing else, so they cannot cheat.
 */
export interface SeatView {
  seat: Seat
  hand: readonly Card[]
  trick: readonly Play[]
  firstTrick: boolean
  heartsBroken: boolean
  /** Every card played this hand, the current trick included. */
  played: readonly Play[]
  /** Points taken in tricks so far this hand, per seat. */
  points: readonly number[]
}

export function viewFor(game: Game, seat: Seat): SeatView {
  return {
    ...contextFor(game, seat),
    seat,
    played: game.played,
    points: pointsTaken(game),
  }
}

const TOP_SPADES: readonly Card[] = ['QS', 'KS', 'AS']

function lowToHigh(cards: readonly Card[]): Card[] {
  return [...cards].sort(byRank)
}

function highest(cards: readonly Card[]): Card {
  const sorted = lowToHigh(cards)
  return sorted[sorted.length - 1]
}

function countSuit(hand: readonly Card[], suit: Suit): number {
  return hand.filter((card) => suitOf(card) === suit).length
}

/**
 * How keen Medium is to pass a card: the Queen, Ace and King of spades first,
 * then hearts from the top, then anything else from the top.
 */
function passPriority(card: Card): number {
  if (card === 'QS') return 100
  if (card === 'AS') return 90
  if (card === 'KS') return 85
  // Every heart outranks every other card but the top spades.
  return suitOf(card) === 'H' ? rankOf(card) + 20 : rankOf(card)
}

/**
 * Hard's version: the top spades stay when five or more spades protect them,
 * and a club or diamond suit of one or two cards is worth emptying, so it can
 * start discarding sooner.
 */
function hardPassPriority(hand: readonly Card[]): (card: Card) => number {
  const longSpades = countSuit(hand, 'S') >= 5
  return (card) => {
    if (longSpades && TOP_SPADES.includes(card)) return rankOf(card) - 20
    const suit = suitOf(card)
    let priority = passPriority(card)
    if ((suit === 'C' || suit === 'D') && countSuit(hand, suit) <= 2) {
      priority += 20
    }
    return priority
  }
}

/** The three cards a computer seat passes from `hand`. */
export function choosePass(
  hand: readonly Card[],
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Card[] {
  if (difficulty === 'very-easy') {
    const pool = [...hand]
    const chosen: Card[] = []
    while (chosen.length < 3) {
      const card = pick(pool, rng)
      chosen.push(card)
      pool.splice(pool.indexOf(card), 1)
    }
    return chosen
  }
  if (difficulty === 'easy') return lowToHigh(hand).slice(-3)

  const priority = difficulty === 'hard' ? hardPassPriority(hand) : passPriority
  return [...hand]
    .sort((a, b) => priority(b) - priority(a) || byRank(b, a))
    .slice(0, 3)
}

/**
 * Another seat that has taken every point so far this hand, and at least ten
 * of them: someone who may be about to shoot the moon. Hard only.
 */
export function moonThreat(view: SeatView): Seat | null {
  const holders = SEATS.filter((seat) => view.points[seat] > 0)
  if (holders.length !== 1) return null
  const [holder] = holders
  if (holder === view.seat || view.points[holder] < 10) return null
  return holder
}

/**
 * The card a computer seat plays, from what it can see. Every level does a
 * fixed amount of sorting over at most thirteen cards: no search, so a move
 * never freezes the screen.
 */
export function choosePlay(
  view: SeatView,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Card {
  const legal = legalFrom(view)
  if (legal.length === 1) return legal[0]
  if (difficulty === 'very-easy') return pick(legal, rng)

  const ascending = lowToHigh(legal)
  const lowest = ascending[0]
  const top = ascending[ascending.length - 1]
  const queenOut = !view.played.some((p) => p.card === QUEEN_OF_SPADES)

  if (view.trick.length === 0) {
    if (difficulty === 'easy') return lowest
    // Hard drives the Queen out: lead the highest spade that cannot be forced
    // to take her, while she is still in someone else's hand.
    if (
      difficulty === 'hard' &&
      queenOut &&
      !view.hand.includes(QUEEN_OF_SPADES)
    ) {
      const lowSpades = ascending.filter(
        (c) => suitOf(c) === 'S' && rankOf(c) < 12,
      )
      if (lowSpades.length > 0) return lowSpades[lowSpades.length - 1]
    }
    if (queenOut) {
      const safer = ascending.filter((c) => !TOP_SPADES.includes(c))
      if (safer.length > 0) return safer[0]
    }
    return lowest
  }

  const led = suitOf(view.trick[0].card)
  const following = suitOf(legal[0]) === led
  if (difficulty === 'easy') return following ? lowest : top

  const best = winningPlay(view.trick)
  const trickPoints = pointsIn(view.trick.map((p) => p.card))
  const notQueen = ascending.filter((c) => c !== QUEEN_OF_SPADES)
  const highestSafe = notQueen.length > 0 ? highest(notQueen) : QUEEN_OF_SPADES

  if (difficulty === 'hard') {
    const threat = moonThreat(view)
    if (threat !== null && best.seat === threat) {
      // Take a point off them: one card is enough to spoil a moon.
      if (following && trickPoints > 0) {
        // The cheapest card that wins it -- and not the Queen while another
        // card would do, since one point is all it takes.
        const beat = ascending.filter((c) => rankOf(c) > rankOf(best.card))
        const cheap = beat.filter((c) => c !== QUEEN_OF_SPADES)
        if (cheap.length > 0) return cheap[0]
        if (beat.length > 0) return beat[0]
      }
      // And stop feeding them hearts.
      if (!following) {
        const blank = ascending.filter((c) => pointsOf(c) === 0)
        if (blank.length > 0) return highest(blank)
      }
    }
  }

  if (following) {
    // Last to a pointless trick: take it, and shed a high card doing so.
    if (view.trick.length === 3 && trickPoints === 0) return highestSafe
    const under = ascending.filter((c) => rankOf(c) < rankOf(best.card))
    if (under.length > 0) return under[under.length - 1]
    return highestSafe
  }

  if (legal.includes(QUEEN_OF_SPADES)) return QUEEN_OF_SPADES
  if (queenOut) {
    for (const card of ['AS', 'KS'] as const) {
      if (legal.includes(card)) return card
    }
  }
  const hearts = ascending.filter((c) => suitOf(c) === 'H')
  if (hearts.length > 0) return highest(hearts)
  return top
}

/** The seat to move picks its card: `choosePlay` over its own view. */
export function computerPlay(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Card {
  return choosePlay(viewFor(game, game.turn), difficulty, rng)
}
