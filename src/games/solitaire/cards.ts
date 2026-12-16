import type { Rng } from '../shared/difficulty'

/**
 * A standard 52-card deck: the part of Solitaire that knows nothing about
 * Klondike. Kept apart from the rules so it can be promoted to
 * `../shared/` the day a second card game wants it, without dragging the
 * tableau along.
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
  readonly faceUp: boolean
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

/**
 * A stable identity for a card, ignoring which way up it lies. There is one
 * of each card in a deck, so this is unique within a game and works as an
 * `{#each}` key.
 */
export function cardId(card: Card): string {
  return `${RANK_LABELS[card.rank - 1]}${SUIT_CODES[card.suit]}`
}

export function withFace(card: Card, faceUp: boolean): Card {
  return card.faceUp === faceUp ? card : { ...card, faceUp }
}

/** All 52 cards, face down, in suit-then-rank order. */
export function fullDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    RANK_LABELS.map((_, index) => ({ rank: index + 1, suit, faceUp: false })),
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
 * Reads a fixture code: `QH` is a face-up Queen of hearts, `-QH` the same card
 * face down, `10C` the ten of clubs. Throws on anything else, so a typo in a
 * test layout fails loudly rather than dealing a phantom card.
 */
export function cardFromCode(code: string): Card {
  const faceUp = !code.startsWith('-')
  const body = faceUp ? code : code.slice(1)
  const rank = RANK_LABELS.indexOf(
    body.slice(0, -1) as (typeof RANK_LABELS)[number],
  )
  const suit = SUIT_CODES.indexOf(body.slice(-1))
  if (rank < 0 || suit < 0) throw new Error(`Not a card: ${code}`)
  return { rank: rank + 1, suit: suit as Suit, faceUp }
}
