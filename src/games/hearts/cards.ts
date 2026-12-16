import type { Rng } from '../shared/difficulty'

/**
 * A standard 52-card deck, aces high: the part of Hearts that knows nothing
 * about tricks or points. Kept apart from the rules so it can be promoted to
 * `../shared/` once a second trick-taking game wants it.
 *
 * A card is a short code such as `QS` or `10H` -- rank, then suit -- so a
 * fixture reads like a hand written on paper, and equality is plain `===`.
 */

export type Suit = 'C' | 'D' | 'S' | 'H'
export type Rank =
  '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A'
export type Card = `${Rank}${Suit}`

/** Clubs, diamonds, spades, hearts: the order your hand is sorted in. */
export const SUITS: readonly Suit[] = ['C', 'D', 'S', 'H']

/** Lowest first; the 2 is the lowest card of each suit and the ace the highest. */
export const RANKS: readonly Rank[] = [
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
  'A',
]

export const SUIT_NAMES: Record<Suit, string> = {
  C: 'clubs',
  D: 'diamonds',
  S: 'spades',
  H: 'hearts',
}

export const SUIT_SYMBOLS: Record<Suit, string> = {
  C: '♣',
  D: '♦',
  S: '♠',
  H: '♥',
}

const RANK_NAMES: Partial<Record<Rank, string>> = {
  J: 'Jack',
  Q: 'Queen',
  K: 'King',
  A: 'Ace',
}

export const DECK: readonly Card[] = SUITS.flatMap((suit) =>
  RANKS.map((rank): Card => `${rank}${suit}`),
)

export function suitOf(card: Card): Suit {
  return card.slice(-1) as Suit
}

export function rankLabel(card: Card): Rank {
  return card.slice(0, -1) as Rank
}

/** 2 for a two up to 14 for an ace. */
export function rankOf(card: Card): number {
  return RANKS.indexOf(rankLabel(card)) + 2
}

export function isRed(card: Card): boolean {
  const suit = suitOf(card)
  return suit === 'D' || suit === 'H'
}

/** "Queen of spades" -- what a screen reader says for a card. */
export function cardName(card: Card): string {
  const rank = rankLabel(card)
  return `${RANK_NAMES[rank] ?? rank} of ${SUIT_NAMES[suitOf(card)]}`
}

/** "Q♠" -- what the status line prints. */
export function shortName(card: Card): string {
  return `${rankLabel(card)}${SUIT_SYMBOLS[suitOf(card)]}`
}

/** By suit (clubs, diamonds, spades, hearts), then by rank within it. */
export function bySuit(a: Card, b: Card): number {
  return (
    SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || rankOf(a) - rankOf(b)
  )
}

/** By rank first, the suit order only breaking ties, so "lowest" is a card. */
export function byRank(a: Card, b: Card): number {
  return (
    rankOf(a) - rankOf(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b))
  )
}

export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort(bySuit)
}

/** Fisher-Yates over a copy of the deck. */
export function shuffle(rng: Rng): Card[] {
  const deck = [...DECK]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

/** Parses a space-separated list of codes, for fixtures: `cards('2C QS AH')`. */
export function cards(text: string): Card[] {
  const codes = text.trim().split(/\s+/).filter(Boolean)
  for (const code of codes) {
    if (!(DECK as readonly string[]).includes(code)) {
      throw new Error(`Not a card: ${code}`)
    }
  }
  return codes as Card[]
}
