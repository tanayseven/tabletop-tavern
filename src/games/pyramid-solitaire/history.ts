import { plural } from '../shared/text'
import { shortName, type Card } from './cards'
import { outcome, pyramidLeft, type Game } from './game'
import type { Table } from './table'

/** One removal or turn of the stock, from the games either side of it. */
export function moveText(before: Game, after: Game): string {
  if (after.pass > before.pass) {
    return `Turned the waste back over for pass ${after.pass}`
  }
  if (after.stock.length < before.stock.length) {
    return `Turned ${shortName(after.waste[after.waste.length - 1])}`
  }
  const gone: Card[] = before.pyramid.filter(
    (card, i): card is Card => card !== null && after.pyramid[i] === null,
  )
  if (after.waste.length < before.waste.length) {
    gone.push(before.waste[before.waste.length - 1])
  }
  return `Removed ${gone.map(shortName).join(' and ')}`
}

/** A click's effect on the game, or null if it moved nothing. */
export function changeOf(
  before: Table,
  after: Table,
): { kind: 'move' | 'undo'; text: string } | null {
  if (before.game === after.game) return null
  if (after.history.length < before.history.length) {
    return {
      kind: 'undo',
      text: `Took back: ${moveText(after.game, before.game)}`,
    }
  }
  return { kind: 'move', text: moveText(before.game, after.game) }
}

/** How the game ended, or null while it is still being played. */
export function endText(game: Game): string | null {
  switch (outcome(game)) {
    case 'won':
      return 'Pyramid cleared: you win'
    case 'lost':
      return `No moves left: ${plural(pyramidLeft(game), 'card')} still in the pyramid`
    case 'playing':
      return null
  }
}
