import { faceOf, type Game } from './game'

/**
 * The pair just turned, for the History section. Names only: saying where the
 * cards lie would remember them for the player.
 */
export function describePair(game: Game): string {
  const { a, b, match } = game.last!
  return match
    ? `Found a pair of ${faceOf(game, a).plural}`
    : `${faceOf(game, a).name} and ${faceOf(game, b).name}: no match`
}
