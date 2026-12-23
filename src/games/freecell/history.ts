import { cardId, shortName, SUITS, type Card } from './cards'
import { newGame, type Game } from './game'
import type { Table } from './table'

/** The cards on `after` that weren't on `before`, deepest first. */
function gained(before: readonly Card[], after: readonly Card[]): Card[] {
  const had = new Set(before.map(cardId))
  return after.filter((card) => !had.has(cardId(card)))
}

/** The cards that reached a foundation, lowest first, as they went up. */
function risen(before: Game, after: Game): Card[] {
  return SUITS.flatMap((suit) => {
    const from = before.foundations[suit]
    const count = Math.max(0, after.foundations[suit] - from)
    return Array.from({ length: count }, (_, i) => ({
      suit,
      rank: from + i + 1,
    }))
  }).sort((a, b) => a.rank - b.rank)
}

/** Up to three cards by name; a longer burst as its first and a count. */
function named(cards: readonly Card[]): string {
  return cards.length > 3
    ? `${shortName(cards[0])} and ${cards.length - 1} more`
    : cards.map(shortName).join(', ')
}

/** "2♦ went up on its own", or nothing. */
function wentUp(cards: readonly Card[]): string {
  if (cards.length === 0) return ''
  return `${named(cards)} went up on ${cards.length > 1 ? 'their' : 'its'} own`
}

function placed(before: Game, after: Game): string {
  for (let i = 0; i < after.columns.length; i++) {
    const cards = gained(before.columns[i], after.columns[i])
    if (cards.length === 0) continue
    const more = cards.length > 1 ? ` and ${cards.length - 1} more` : ''
    return `${shortName(cards[0])}${more} to column ${i + 1}`
  }
  for (let i = 0; i < after.cells.length; i++) {
    const card = after.cells[i]
    const was = before.cells[i]
    if (card && (!was || cardId(was) !== cardId(card))) {
      return `${shortName(card)} to free cell ${i + 1}`
    }
  }
  return ''
}

/** One move and the automatic ones it set off, from the games either side. */
export function moveText(before: Game, after: Game): string {
  const up = risen(before, after)
  const move = placed(before, after)
  if (move) return [move, wentUp(up)].filter(Boolean).join('. ')
  // The player's own card is among these; which one makes no difference.
  return `${named(up)} to ${up.length > 1 ? 'the foundations' : 'its foundation'}`
}

/** What went up as part of the deal itself, or nothing. */
export function dealText(table: Table): string {
  return wentUp(risen(newGame(table.start), table.game))
}

/** A click's effect on the game, or null if it moved nothing. */
export function changeOf(
  before: Table,
  after: Table,
): { kind: 'move' | 'undo'; text: string } | null {
  if (after.past.length < before.past.length) {
    // Auto-move may have been switched on since, and send cards up again.
    const previous = before.past[before.past.length - 1]
    const again = wentUp(risen(previous, after.game))
    const text = `Took back: ${moveText(previous, before.game)}`
    return { kind: 'undo', text: again ? `${text}. Then ${again}` : text }
  }
  if (after.past.length > before.past.length) {
    return { kind: 'move', text: moveText(before.game, after.game) }
  }
  // No move was made, but switching auto-move on can send cards up.
  const text = wentUp(risen(before.game, after.game))
  return text ? { kind: 'move', text } : null
}
