import type { Rng } from '../shared/difficulty'

/**
 * A standard 52-card deck and the numbered shuffle that deals it: the part of
 * TriPeaks that knows nothing about peaks. Kept apart from the rules so it can
 * be promoted to `../shared/` once the card games agree on one shape, rather
 * than another game reaching in here for it.
 *
 * Suit and colour play no part in TriPeaks' rules; they exist so a card can be
 * drawn and named.
 */

/** Spades, hearts, diamonds, clubs. */
export type Suit = 0 | 1 | 2 | 3

export const SUITS: readonly Suit[] = [0, 1, 2, 3]

const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'] as const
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
export const KING = 13

export interface Card {
  /** 1 (Ace) to 13 (King). */
  readonly rank: number
  readonly suit: Suit
}

export function isRed(card: Card): boolean {
  return card.suit === 1 || card.suit === 2
}

/** `Ace`, `8`, `Queen` -- a rank on its own, as the status line names it. */
export function rankName(rank: number): string {
  return RANK_NAMES[rank - 1]
}

/** `a 7`, `an 8`, `an Ace` -- the article that reads right aloud. */
export function withArticle(rank: number): string {
  return `${rank === ACE || rank === 8 ? 'an' : 'a'} ${rankName(rank)}`
}

/** `8♠` -- what the card face shows. */
export function shortName(card: Card): string {
  return `${RANK_LABELS[card.rank - 1]}${SUIT_SYMBOLS[card.suit]}`
}

/** `8 of spades` -- what a screen reader hears and the status line prints. */
export function longName(card: Card): string {
  return `${rankName(card.rank)} of ${SUIT_NAMES[card.suit]}`
}

/** A stable identity: there is one of each card in a deck. */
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
 * A small seeded generator (mulberry32). Deal numbers must give the same
 * cards on every device and every visit, which `Math.random` can't promise.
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
 * The deck a deal number produces. The seed is spread out first, so deals 1
 * and 2 don't start from neighbouring generator states.
 */
export function numberedDeck(deal: number): Card[] {
  return shuffle(
    fullDeck(),
    seededRng(Math.imul(deal, 0x9e3779b1) ^ 0x5bd1e995),
  )
}

/**
 * Reads a fixture code: `QH` is the Queen of hearts, `10C` the ten of clubs.
 * Throws on anything else, so a typo in a test layout fails loudly rather
 * than dealing a phantom card.
 */
export function cardFromCode(code: string): Card {
  const rank = RANK_LABELS.indexOf(
    code.slice(0, -1) as (typeof RANK_LABELS)[number],
  )
  const suit = SUIT_CODES.indexOf(code.slice(-1))
  if (rank < 0 || suit < 0) throw new Error(`Not a card: ${code}`)
  return { rank: rank + 1, suit: suit as Suit }
}
