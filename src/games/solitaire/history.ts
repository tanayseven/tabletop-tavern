import { cardId, longName, SUITS, type Card } from './cards'
import type { Game } from './game'
import type { Table } from './table'

/** The cards on `after` that weren't on `before`, bottom first. */
function gained(before: readonly Card[], after: readonly Card[]): Card[] {
  const had = new Set(before.map(cardId))
  return after.filter((card) => !had.has(cardId(card)))
}

function named(cards: readonly Card[]): string {
  const more = cards.length - 1
  if (more === 0) return longName(cards[0])
  return `${longName(cards[0])} and ${more} more`
}

/** One move, from the two positions either side of it. */
export function moveText(before: Game, after: Game): string {
  if (after.stock.length < before.stock.length) {
    // Every turned card lands face up on the waste, so naming them all gives
    // nothing away.
    return `Drew ${gained(before.waste, after.waste).map(longName).join(', ')}`
  }
  if (after.stock.length > before.stock.length) return 'Turned the waste over'

  // The card uncovered by a move turns itself over.
  const turned = before.tableau.flatMap((column, i) => {
    const top = column[after.tableau[i].length - 1]
    const now = after.tableau[i].at(-1)
    return top && !top.faceUp && now?.faceUp ? [now] : []
  })
  const extra = turned.length > 0 ? `. Turned up ${longName(turned[0])}` : ''

  for (const suit of SUITS) {
    const up = gained(before.foundations[suit], after.foundations[suit])
    if (up.length > 0) return `${named(up)} to its foundation${extra}`
  }
  for (let i = 0; i < after.tableau.length; i++) {
    const placed = gained(before.tableau[i], after.tableau[i])
    if (placed.length > 0) return `${named(placed)} to column ${i + 1}${extra}`
  }
  return ''
}

/** A click's effect on the game, or null if it moved nothing. */
export function changeOf(
  before: Table,
  after: Table,
): { kind: 'move' | 'undo'; text: string } | null {
  if (before.game === after.game) return null
  if (after.past.length < before.past.length) {
    // Without the card it turned up: that one is face down again.
    const taken = moveText(after.game, before.game).split('. Turned up')[0]
    return { kind: 'undo', text: `Took back: ${taken}` }
  }
  return { kind: 'move', text: moveText(before.game, after.game) }
}
