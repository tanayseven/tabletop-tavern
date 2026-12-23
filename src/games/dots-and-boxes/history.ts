import { plural } from '../shared/text'
import { geometryOf, type Game } from './game'

/** The line just drawn and any boxes it took, for the History section. */
export function describeLine(game: Game): string {
  const { name } = geometryOf(game.size).lines[game.last!]
  return game.lastClaimed > 0
    ? `${name}, took ${plural(game.lastClaimed, 'box', 'boxes')}`
    : name
}
