import { KING, longName, SUIT_NAMES, type Card } from './cards'
import { RUNS_TO_WIN, type Game } from './game'
import type { Table } from './table'

/** The cards of `from` that are not in `to`. Copies of a card differ by id. */
function missing(from: readonly Card[], to: readonly Card[]): Card[] {
  const there = new Set(to.map((card) => card.id))
  return from.filter((card) => !there.has(card.id))
}

function named(cards: readonly Card[]): string {
  const more = cards.length - 1
  if (more === 0) return longName(cards[0])
  return `${longName(cards[0])} and ${more} more`
}

/** One move without what it uncovered, from the games either side of it. */
export function moveText(before: Game, after: Game): string {
  if (after.stock.length < before.stock.length) return 'Dealt a row of ten'

  const lost = before.tableau.map((column, i) =>
    missing(column, after.tableau[i]),
  )
  let to = after.tableau.findIndex(
    (column, i) => missing(column, before.tableau[i]).length > 0,
  )
  // A column where a run was finished gains nothing: it loses the King and
  // what was on it, along with the cards that finished it.
  if (to < 0) to = lost.findIndex((cards) => cards[0]?.rank === KING)
  const moved = lost.find((cards, i) => i !== to && cards.length > 0)
  return moved ? `${named(moved)} to column ${to + 1}` : ''
}

/** What the move turned up, and any runs it finished. */
function extras(before: Game, after: Game): string[] {
  const down = new Set(
    before.tableau.flat().flatMap((card) => (card.faceUp ? [] : [card.id])),
  )
  const turned = after.tableau
    .flat()
    .filter((card) => card.faceUp && down.has(card.id))
  const done = before.completed.length
  return [
    ...(turned.length > 0
      ? [`Turned up ${turned.map(longName).join(', ')}`]
      : []),
    ...after.completed
      .slice(done)
      .map(
        (suit, i) =>
          `Run of ${SUIT_NAMES[suit]} complete, ${done + i + 1} of ${RUNS_TO_WIN}`,
      ),
  ]
}

/** A click's effect on the game, or null if it moved nothing. */
export function changeOf(
  before: Table,
  after: Table,
): { kind: 'move' | 'undo'; text: string } | null {
  if (before.game === after.game) return null
  if (after.past.length < before.past.length) {
    // Without the card it turned up: that one is face down again.
    return {
      kind: 'undo',
      text: `Took back: ${moveText(after.game, before.game)}`,
    }
  }
  const text = [
    moveText(before.game, after.game),
    ...extras(before.game, after.game),
  ].join('. ')
  return { kind: 'move', text }
}
