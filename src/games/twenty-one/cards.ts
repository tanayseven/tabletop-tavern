import type { Rng } from '../shared/difficulty'

/**
 * Playing cards and hand totals: the part of Twenty-One that knows nothing
 * about turns, results or the dealer. Kept apart from the rules so it can be
 * promoted to `../shared/` alongside the other card games' decks one day.
 */

/** Spades, hearts, diamonds, clubs. */
export type Suit = 0 | 1 | 2 | 3

export const SUITS: readonly Suit[] = [0, 1, 2, 3]
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'] as const
export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'] as const

/** Ace is 1, King is 13. Indexed by `rank - 1`. */
export const RANK_LABELS = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
] as const

const RANK_NAMES = [
  'Ace',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'Jack',
  'Queen',
  'King',
] as const

export const ACE = 1

export interface Card {
  /** 1 (Ace) to 13 (King). */
  readonly rank: number
  readonly suit: Suit
}

export function isRed(card: Card): boolean {
  return card.suit === 1 || card.suit === 2
}

/** `10♥` — what a card's corner shows. */
export function shortName(card: Card): string {
  return `${RANK_LABELS[card.rank - 1]}${SUIT_SYMBOLS[card.suit]}`
}

/** `Queen of hearts` — what a screen reader hears. */
export function longName(card: Card): string {
  return `${RANK_NAMES[card.rank - 1]} of ${SUIT_NAMES[card.suit]}`
}

/** One letter per rank (T for ten) and per suit, for fixture codes. */
const RANK_CODES = 'A23456789TJQK'
const SUIT_CODES = 'SHDC'

/** `KS` is the King of spades, `TH` the 10 of hearts. Tests read these. */
export function parseCard(code: string): Card {
  const rank = RANK_CODES.indexOf(code[0]) + 1
  const suit = SUIT_CODES.indexOf(code[1])
  if (code.length !== 2 || rank === 0 || suit < 0) {
    throw new Error(`not a card code: ${code}`)
  }
  return { rank, suit: suit as Suit }
}

export function cardCode(card: Card): string {
  return `${RANK_CODES[card.rank - 1]}${SUIT_CODES[card.suit]}`
}

/** Aces count 1 here; `handTotal` decides when one counts 11 instead. */
export function cardValue(card: Card): number {
  return Math.min(card.rank, 10)
}

/** 10, Jack, Queen and King: the cards that make a natural with an ace. */
export function isTenValue(card: Card): boolean {
  return cardValue(card) === 10
}

export interface Total {
  /** The best total: an ace counts 11 whenever that keeps the hand at 21 or under. */
  total: number
  /** An ace is currently counting 11, so the next card cannot bust the hand. */
  soft: boolean
}

/** Only one ace can ever count 11 -- two would make 22 -- so it is one check. */
export function handTotal(cards: readonly Card[]): Total {
  let hard = 0
  let aces = 0
  for (const card of cards) {
    hard += cardValue(card)
    if (card.rank === ACE) aces += 1
  }
  const soft = aces > 0 && hard + 10 <= 21
  return { total: soft ? hard + 10 : hard, soft }
}

/** An ace and a ten-value card, as the first two cards of an unsplit hand. */
export function isTwoCardTwentyOne(cards: readonly Card[]): boolean {
  return cards.length === 2 && handTotal(cards).total === 21
}

/** `Soft 17`, `16` or `Bust (24)`; the caller decides when it is a natural. */
export function totalText(cards: readonly Card[]): string {
  const { total, soft } = handTotal(cards)
  if (total > 21) return `Bust (${total})`
  return soft ? `Soft ${total}` : String(total)
}

/** `decks` standard 52-card packs, in a fixed order. */
export function packs(decks: number): Card[] {
  const cards: Card[] = []
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) cards.push({ rank, suit })
    }
  }
  return cards
}

/** Fisher-Yates on a copy; the input is left alone. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
