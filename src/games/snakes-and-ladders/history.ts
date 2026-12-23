import type { Game, Report } from './game'
import { describeMove, ordinal, placesText, seatLabel } from './text'

/**
 * One roll for the History section: the status line's own words without the
 * name, which heads the entry.
 */
export function describeRoll(report: Report): string {
  const text = describeMove(report, []).slice(seatLabel(report.seat).length + 1)
  const place =
    report.place === null ? '' : `, finishing ${ordinal(report.place)}`
  return text.charAt(0).toUpperCase() + text.slice(1) + place
}

/** The result, once the game is over. `name` words a seat as its tile does. */
export function describeResult(
  game: Game,
  name: (seat: number) => string,
): string {
  return game.places.length > 1
    ? `Final places: ${placesText(game.places)}`
    : `${name(game.places[0])} wins`
}
