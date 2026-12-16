import type { Rng } from '../shared/difficulty'

/**
 * A standard 52-card deck: the part of FreeCell that knows nothing about
 * FreeCell. Solitaire keeps a near-identical module of its own; the two are
 * deliberately not shared yet (one game may not import another's modules), and
 * are the obvious first thing to promote to `../shared/` once both settle.
 *
 * Every card in FreeCell is dealt face up, so unlike Solitaire's card there is
 * no face to track.
 */

/** Spades, hearts, diamonds, clubs — the order the foundations are laid out. */
export type Suit = 0 | 1 | 2 | 3

export const SUITS: readonly Suit[] = [0, 1, 2, 3]

export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'] as const
export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'] as const
/** One letter per suit, for fixture codes such as `QH`. */
const SUIT_CODES = 'SHDC'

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

export const RANK_NAMES = [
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
export const KING = 13

export interface Card {
  /** 1 (Ace) to 13 (King). */
  readonly rank: number
  readonly suit: Suit
}

export function isRed(card: Card): boolean {
  return card.suit === 1 || card.suit === 2
}

/** Hearts and diamonds share a colour, as do spades and clubs. */
export function sameColour(a: Card, b: Card): boolean {
  return isRed(a) === isRed(b)
}

/** `7♥` — what the status line prints. */
export function shortName(card: Card): string {
  return `${RANK_LABELS[card.rank - 1]}${SUIT_SYMBOLS[card.suit]}`
}

/** `Queen of hearts` — what a screen reader hears. */
export function longName(card: Card): string {
  return `${RANK_NAMES[card.rank - 1]} of ${SUIT_NAMES[card.suit]}`
}

/** Unique within a deck, so it works as an `{#each}` key. */
export function cardId(card: Card): string {
  return `${RANK_LABELS[card.rank - 1]}${SUIT_CODES[card.suit]}`
}

/** All 52 cards in suit-then-rank order. */
export function fullDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    RANK_LABELS.map((_, index) => ({ rank: index + 1, suit })),
  )
}

/** A Fisher-Yates shuffle into a new array; `items` is left untouched. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/**
 * A small seeded generator (mulberry32). The deal numbers depend on it
 * bit-for-bit, so it must never change: the doc promises that a number gives
 * the same layout on every device and in every later version.
 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Reads a fixture code: `QH` is the Queen of hearts, `10C` the ten of clubs.
 * Throws on anything else, so a typo in a test layout fails loudly rather than
 * dealing a phantom card.
 */
export function cardFromCode(code: string): Card {
  const rank = RANK_LABELS.indexOf(
    code.slice(0, -1) as (typeof RANK_LABELS)[number],
  )
  const suit = SUIT_CODES.indexOf(code.slice(-1))
  if (rank < 0 || suit < 0) throw new Error(`Not a card: ${code}`)
  return { rank: rank + 1, suit: suit as Suit }
}
