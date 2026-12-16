import type { Rng } from '../shared/difficulty'

/**
 * The cards of Spider: 104 of them, eight full sets of Ace to King, drawn from
 * one, two or four suits. Kept apart from the rules, as Solitaire keeps its
 * deck apart from Klondike, so the part that knows nothing about Spider can be
 * promoted to `../shared/` once two card games agree on its shape.
 */

/** Spades, hearts, diamonds, clubs. */
export type Suit = 0 | 1 | 2 | 3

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
  /**
   * Unique within a game. Spider has two or more of every card, so rank and
   * suit alone can't tell them apart -- and an `{#each}` key must.
   */
  readonly id: number
  /** 1 (Ace) to 13 (King). */
  readonly rank: number
  readonly suit: Suit
  readonly faceUp: boolean
}

/** How many suits the 104 cards are drawn from: the game's difficulty. */
export type SuitCount = 1 | 2 | 4

/** Which suits each choice deals: spades first, then hearts, then the rest. */
export function suitsFor(count: SuitCount): Suit[] {
  return ([0, 1, 2, 3] as const).slice(0, count)
}

export function isRed(card: Pick<Card, 'suit'>): boolean {
  return card.suit === 1 || card.suit === 2
}

export function rankName(rank: number): string {
  return RANK_NAMES[rank - 1]
}

/** `a 7`, `an 8`, `an Ace` -- the article the status line needs. */
export function withArticle(rank: number): string {
  const name = rankName(rank)
  return `${rank === ACE || rank === 8 ? 'an' : 'a'} ${name}`
}

/** `7♥` -- what fits in a card's corner. */
export function shortName(card: Pick<Card, 'rank' | 'suit'>): string {
  return `${RANK_LABELS[card.rank - 1]}${SUIT_SYMBOLS[card.suit]}`
}

/** `Queen of hearts` -- what a screen reader hears. */
export function longName(card: Pick<Card, 'rank' | 'suit'>): string {
  return `${RANK_NAMES[card.rank - 1]} of ${SUIT_NAMES[card.suit]}`
}

export function withFace(card: Card, faceUp: boolean): Card {
  return card.faceUp === faceUp ? card : { ...card, faceUp }
}

/**
 * All 104 cards, face down: eight sets of Ace to King, shared evenly between
 * the suits in play -- eight sets of spades, four each of two suits, or two
 * each of four.
 */
export function spiderDeck(count: SuitCount): Card[] {
  const copies = 8 / count
  const cards: Card[] = []
  for (const suit of suitsFor(count)) {
    for (let copy = 0; copy < copies; copy++) {
      for (let rank = ACE; rank <= KING; rank++) {
        cards.push({ id: cards.length, rank, suit, faceUp: false })
      }
    }
  }
  return cards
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
 * test layout fails loudly rather than dealing a phantom card. Fixtures get
 * their ids from the caller, which numbers them in order.
 */
export function cardFromCode(code: string, id = 0): Card {
  const faceUp = !code.startsWith('-')
  const body = faceUp ? code : code.slice(1)
  const rank = RANK_LABELS.indexOf(
    body.slice(0, -1) as (typeof RANK_LABELS)[number],
  )
  const suit = SUIT_CODES.indexOf(body.slice(-1))
  if (rank < 0 || suit < 0) throw new Error(`Not a card: ${code}`)
  return { id, rank: rank + 1, suit: suit as Suit, faceUp }
}

/** The inverse of `cardFromCode`, for comparing piles in tests. */
export function codeOf(card: Card): string {
  return `${card.faceUp ? '' : '-'}${RANK_LABELS[card.rank - 1]}${SUIT_CODES[card.suit]}`
}
