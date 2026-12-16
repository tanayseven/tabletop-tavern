import { cardFromCode, fullDeck, type Card } from './cards'
import { COLUMN_LENGTHS, type Game } from './game'

/**
 * Prepared layouts for the tests. Nothing in the game imports this; it lives
 * beside the rules rather than in one test file because the rules, table and
 * component tests all deal from it.
 */

/** `['9C', '8H']` -> those cards, deepest first. */
export function cards(codes: readonly string[]): Card[] {
  return codes.map(cardFromCode)
}

/**
 * A full 52-card deal in which `tops` gives the cards nearest the foot of some
 * columns (deepest first). Every other card fills the columns from the bottom
 * up, lowest ranks deepest, so each column still holds 7, 7, 7, 7, 6, 6, 6, 6
 * and every card is used once. Any such layout is a possible shuffle. The
 * filler buries the low cards, so nothing goes up unless `tops` shows it.
 */
export function fixedDeal(
  tops: Readonly<Record<number, readonly string[]>>,
): Card[][] {
  const spec = COLUMN_LENGTHS.map((_, i) => cards(tops[i] ?? []))
  const used = new Set<string>()
  for (const card of spec.flat()) {
    const key = `${card.rank}/${card.suit}`
    if (used.has(key)) throw new Error(`Card used twice: ${key}`)
    used.add(key)
  }
  const rest = fullDeck()
    .filter((card) => !used.has(`${card.rank}/${card.suit}`))
    .sort((a, b) => a.rank - b.rank || a.suit - b.suit)
  const filler = COLUMN_LENGTHS.map((n, i) => n - spec[i].length)
  if (filler.some((f) => f < 0)) throw new Error('Column too long')
  const columns: Card[][] = COLUMN_LENGTHS.map(() => [])
  for (let layer = 0; layer < 7; layer++) {
    for (let i = 0; i < columns.length; i++) {
      if (layer < filler[i]) columns[i].push(rest.shift() as Card)
    }
  }
  return columns.map((column, i) => [...column, ...spec[i]])
}

/** A deal in which no card lies on a lower one: Kings deepest. */
export function orderedDeal(): Card[][] {
  const deck = fullDeck().sort((a, b) => b.rank - a.rank || a.suit - b.suit)
  const columns: Card[][] = COLUMN_LENGTHS.map(() => [])
  deck.forEach((card, i) => columns[i % columns.length].push(card))
  return columns
}

/**
 * A position built directly, for rules tests that don't need all 52 cards:
 * columns and cells by code (`null` or `'.'` for an empty cell), foundations
 * as the top rank per suit in spades, hearts, diamonds, clubs order.
 */
export function position({
  columns,
  cells = [null, null, null, null],
  foundations = [0, 0, 0, 0],
  moves = 0,
}: {
  columns: readonly (readonly string[])[]
  cells?: readonly (string | null)[]
  foundations?: readonly number[]
  moves?: number
}): Game {
  const padded = [...columns]
  while (padded.length < COLUMN_LENGTHS.length) padded.push([])
  return {
    columns: padded.map(cards),
    cells: cells.map((code) =>
      code === null || code === '.' ? null : cardFromCode(code),
    ),
    foundations: [...foundations],
    moves,
  }
}
