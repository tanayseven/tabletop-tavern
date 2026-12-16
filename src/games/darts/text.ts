import { hitAt, targetName } from './board'
import { dartsLeft, other, type Seat } from './game'
import { isComputerSeat, type Throwing } from './throwing'

/**
 * Everything the Play screen says, as plain functions of the state, so the
 * wording can be tested without rendering. `names` are the two seats' names,
 * from the shared setup's role labels.
 */

export type Names = readonly [string, string]

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** "Player 1 to throw — 501 left, 3 darts to throw." */
export function upNow(state: Throwing, names: Names): string {
  const leg = state.match.leg
  const seat = leg.toThrow
  const who = isComputerSeat(state, seat)
    ? `${names[seat]} is throwing`
    : `${names[seat]} to throw`
  return `${who} — ${leg.remaining[seat]} left, ${plural(dartsLeft(leg), 'dart')} to throw.`
}

function throwsNext(names: Names, seat: Seat): string {
  return `${names[seat]} throws next.`
}

/** What the last dart did, once its visit, leg or match has ended. */
export function verdict(state: Throwing, names: Names): string {
  const last = state.last
  if (!last) return ''
  const { seat, dart, outcome, visitStart } = last
  const hit = `${dart.hit.label}, ${dart.hit.value}`
  const match = state.match
  const legs = `${match.legsWon[seat]}–${match.legsWon[other(seat)]}`

  switch (outcome) {
    case 'continue':
      return `${hit}.`
    case 'visit-over': {
      const left = match.leg.remaining[seat]
      return `${hit}. ${names[seat]} scored ${visitStart - left} this visit, ${left} left. ${throwsNext(names, other(seat))}`
    }
    case 'bust':
      return `${hit}: bust! ${names[seat]} goes back to ${visitStart}. ${throwsNext(names, other(seat))}`
    case 'leg':
      return `${hit}: ${names[seat]} checks out and wins the leg. Legs ${match.legsWon[0]}–${match.legsWon[1]}. ${names[other(match.legStarter)]} throws first in the next leg.`
    case 'match':
      return `${hit}: ${names[seat]} wins the match ${legs}!`
  }
}

/** The status line: always whose throw it is, or what just happened. */
export function statusLine(
  state: Throwing,
  names: Names,
  paused = false,
): string {
  if (paused) return 'Paused. Press Resume to carry on.'
  switch (state.phase) {
    case 'flight':
      return 'Dart in the air…'
    case 'review':
    case 'over':
      return verdict(state, names)
    case 'aim':
    case 'computer': {
      // Mid-visit, the dart just thrown leads into whose throw it still is.
      const lead =
        state.last?.outcome === 'continue' ? verdict(state, names) : ''
      return lead ? `${lead} ${upNow(state, names)}` : upNow(state, names)
    }
  }
}

/** "This visit: T20 (60), S5 (5)". */
export function visitLine(state: Throwing): string {
  const darts = state.match.leg.darts
  if (darts.length === 0) return 'This visit: no darts yet'
  return `This visit: ${darts.map((d) => `${d.hit.short} (${d.hit.value})`).join(', ')}`
}

/** The area under the aim point, or the computer's chosen target. */
export function aimLine(state: Throwing, names: Names): string {
  const seat = state.match.leg.toThrow
  if (state.phase === 'computer' && state.target) {
    return `${names[seat]} aims at ${targetName(state.target)}.`
  }
  if (state.phase === 'over') return ''
  return `Aim: ${hitAt(state.aims[seat]).label}.`
}
