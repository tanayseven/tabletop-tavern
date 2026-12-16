import {
  boxName,
  leaders,
  MAX_ROLLS,
  total,
  type Game,
  type Scored,
} from './game'

/**
 * Everything the status line and the screen reader say, kept out of the
 * component so the wording can be tested without rendering it. Seats are
 * named by a function the caller supplies, since whether a seat is a person
 * or the computer is setup, not rules.
 */

export type NameOf = (seat: number) => string

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** "Player 1 and Player 2", "Player 1, Player 2 and Player 3". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** The last score: what, where, and after how many rolls. */
export function scoredText(last: Scored, nameOf: NameOf): string {
  return (
    `${nameOf(last.seat)} scored ${last.points} in ${boxName(last.box)} ` +
    `after ${plural(last.rolls, 'roll')}.`
  )
}

/** Whose turn it is and how many rolls are left — or how the game ended. */
export function promptText(
  game: Game,
  over: boolean,
  computer: boolean,
  nameOf: NameOf,
): string {
  if (over) {
    if (game.sheets.length === 1) {
      return `Game over — final score ${total(game.sheets[0])}.`
    }
    const top = leaders(game)
    const points = total(game.sheets[top[0]])
    if (top.length === 1) {
      return `Game over — ${nameOf(top[0])} wins with ${points}.`
    }
    return `Game over — shared win: ${listNames(top.map(nameOf))} with ${points} each.`
  }
  const who = nameOf(game.turn)
  if (computer) {
    return game.rolls === 0
      ? `${who} is rolling…`
      : `${who} is playing — roll ${game.rolls} of ${MAX_ROLLS}.`
  }
  if (game.rolls === 0) return `${who}'s turn — roll the dice.`
  if (game.rolls < MAX_ROLLS) {
    return `${who}'s turn — roll ${game.rolls} of ${MAX_ROLLS}: hold dice and roll again, or choose a box.`
  }
  return `${who}'s turn — no rolls left: choose a box.`
}

/** "Die 1: 4, held" — the value, and whether it is held, in words. */
export function dieLabel(index: number, face: number, held: boolean): string {
  return `Die ${index + 1}: ${face === 0 ? 'not rolled' : face}${held ? ', held' : ''}`
}

export function scoreButtonLabel(name: string, points: number): string {
  return `Score ${name} for ${plural(points, 'point')}`
}
