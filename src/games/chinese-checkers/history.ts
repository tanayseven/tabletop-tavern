import { plural } from '../shared/text'
import { holeName, type Move } from './game'

/** One move for the History section: both ends, and the jumps if any. */
export function describeMove(move: Move): string {
  const from = holeName(move.from)
  const how = move.jumps > 0 ? `, ${plural(move.jumps, 'jump')}` : ''
  return `${from.charAt(0).toUpperCase()}${from.slice(1)} to ${holeName(move.to)}${how}`
}
