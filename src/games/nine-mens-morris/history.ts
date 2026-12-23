import { isFlying, NAMES, type Game } from './game'

/** What one action did, for the History section, in the board's own names. */
export function describeAction(before: Game, after: Game): string {
  const last = after.lastMove!
  if (before.pendingRemoval) return `Removed ${NAMES[last.removed!]}`

  const to = NAMES[last.to]
  const mill = after.pendingRemoval ? ', closing a mill' : ''
  if (last.from === null) return `Placed on ${to}${mill}`
  const how = isFlying(before) ? 'Flew ' : ''
  return `${how}${NAMES[last.from]}–${to}${mill}`
}
