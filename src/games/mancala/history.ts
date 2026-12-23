import { plural } from '../shared/text'
import { other, pitNumber, type Side, type Sowing } from './game'

/** One sowing, for the History section. */
export function describeSowing(move: Sowing): string {
  const text = `Pit ${pitNumber(move.hole)}, ${plural(move.sown, 'seed')}`
  if (move.capture) return `${text}: captured ${move.capture.count}`
  return move.extraTurn ? `${text}: another turn` : text
}

/** How the game ended up in the stores, or null while both rows have seeds. */
export function describeSweep(move: Sowing): string | null {
  if (!move.sweep) return null
  const empty: Side = move.sweep.bottom === 0 ? 'bottom' : 'top'
  const keeper = other(empty)
  const left = move.sweep[keeper]
  const row = empty === 'bottom' ? 'Bottom' : 'Top'
  return left === 0
    ? `${row} row is empty`
    : `${row} row is empty: last ${plural(left, 'seed')} to the ${keeper} store`
}
