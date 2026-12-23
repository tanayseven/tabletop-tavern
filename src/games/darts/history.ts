import { other, type Seat } from './game'
import type { Throwing } from './throwing'
import type { Names } from './text'

/** One line for the History section; `seat` is null when it is nobody's move. */
export type Change = {
  seat: Seat | null
  kind: 'move' | 'note' | 'result'
  text: string
}

/**
 * What happened between two consecutive steps of the game clock: a visit
 * finished, a leg or the match won, the next leg begun. A visit is one entry,
 * as on a scoreboard, so nothing is said until its last dart has landed.
 */
export function changesBetween(
  before: Throwing,
  after: Throwing,
  names: Names,
): Change[] {
  const { match, last } = after
  if (before.match.leg.winner !== null && match.leg.winner === null) {
    const leg = match.legsWon[0] + match.legsWon[1] + 1
    return [{ seat: null, kind: 'note', text: `Leg ${leg}` }]
  }
  if (!last || last === before.last || last.outcome === 'continue') return []

  const { seat, outcome, visitStart } = last
  const { darts, remaining } = match.leg
  const hits = darts.map((d) => d.hit.short).join(', ')
  if (outcome === 'bust') {
    return [
      { seat, kind: 'move', text: `${hits}: bust, back to ${visitStart}` },
    ]
  }
  if (outcome === 'visit-over') {
    const left = remaining[seat]
    const text = `${hits}: ${visitStart - left}, ${left} left`
    return [{ seat, kind: 'move', text }]
  }

  const move: Change = {
    seat,
    kind: 'move',
    text: `${hits}: checked out ${visitStart}`,
  }
  const own = match.legsWon[seat]
  const theirs = match.legsWon[other(seat)]
  if (outcome === 'match') {
    const text = `${names[seat]} wins the match ${own}–${theirs}`
    return [move, { seat: null, kind: 'result', text }]
  }
  const text = `${names[seat]} wins the leg. Legs ${match.legsWon[0]}–${match.legsWon[1]}`
  return [move, { seat: null, kind: 'note', text }]
}
