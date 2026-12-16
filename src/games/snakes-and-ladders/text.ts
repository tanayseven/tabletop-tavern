import { winner, type Game, type Report } from './game'
import { FINISH, START } from './layouts'
import type { SeatKind } from './seats'

/**
 * Everything the status line says. Kept out of the component so the wording
 * -- which is the only place some outcomes are told to a player with the
 * sound off -- is tested like the rules.
 */

export function seatLabel(seat: number): string {
  return `Player ${seat + 1}`
}

/** "Player 2 (computer)" -- the status line always says who is the computer. */
export function seatName(seat: number, kinds: readonly SeatKind[]): string {
  return kinds[seat] === 'computer'
    ? `${seatLabel(seat)} (computer)`
    : seatLabel(seat)
}

export function where(square: number): string {
  return square === START ? 'the start' : `square ${square}`
}

export function ordinal(place: number): string {
  return ['1st', '2nd', '3rd', '4th'][place - 1] ?? `${place}th`
}

export function placesText(places: readonly number[]): string {
  return places
    .map((seat, k) => `${ordinal(k + 1)} ${seatLabel(seat)}`)
    .join(', ')
}

function listOf(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function rolled(report: Report): string {
  return report.dice.length === 2
    ? `rolled ${report.dice[0]} and ${report.dice[1]}, moved ${report.moved}`
    : `rolled ${report.moved}`
}

/** Shown while a token is still stepping along the board. */
export function movingText(report: Report, kinds: readonly SeatKind[]): string {
  return `${seatName(report.seat, kinds)} ${rolled(report)}…`
}

/** Who rolled what, where they went and anything that happened on the way. */
export function describeMove(
  report: Report,
  kinds: readonly SeatKind[],
): string {
  const name = seatName(report.seat, kinds)
  const o = report.outcome

  if (o === null) {
    return (
      `${name} ${rolled(report)} — a third six in a row, so the turn is ` +
      `forfeited and the token goes back to ${where(report.forfeitedTo ?? START)}`
    )
  }
  if (o.stayed) {
    return (
      `${name} ${rolled(report)}: needs exactly ${FINISH - report.from} to ` +
      `finish, so stays on ${where(report.from)}`
    )
  }

  let text = `${name} ${rolled(report)}: ${where(report.from)} to ${o.landed}`
  if (o.bounced) text += ' (bounced back off 100)'
  if (o.jump === 'ladder') text += `, then climbed a ladder to ${o.final}`
  if (o.jump === 'snake') text += `, then slid down a snake to ${o.final}`
  if (report.sentBack.length > 0) {
    text += `, sending ${listOf(report.sentBack.map(seatLabel))} back to the start`
  }
  return text
}

function turnText(game: Game, kinds: readonly SeatKind[]): string {
  const name = seatName(game.turn, kinds)
  return kinds[game.turn] === 'computer'
    ? `${name}'s turn — rolling…`
    : `${name}'s turn — press Roll.`
}

/** The whole status line for a settled game -- nothing still animating. */
export function statusText(game: Game, kinds: readonly SeatKind[]): string {
  const report = game.last

  if (game.over && report) {
    const move = describeMove(report, kinds)
    const first = winner(game)
    if (game.places.length > 1) {
      return `${move}. Final places: ${placesText(game.places)}.`
    }
    return `${move}. ${first === null ? '' : seatName(first, kinds)} wins!`
  }

  if (game.pending) {
    const name = seatName(game.turn, kinds)
    const [a, b] = game.pending
    return kinds[game.turn] === 'computer'
      ? `${name} rolled ${a} and ${b}…`
      : `${name} rolled ${a} and ${b} — choose one to move by.`
  }

  if (!report) return turnText(game, kinds)

  let text = describeMove(report, kinds)
  if (report.place !== null) {
    text += `. ${seatName(report.seat, kinds)} finishes ${ordinal(report.place)}`
  }
  if (report.rollAgain) {
    return `${text}. A six — ${seatName(report.seat, kinds)} rolls again.`
  }
  return `${text}. ${turnText(game, kinds)}`
}

/** What a square says to a screen reader: number, any jump, any tokens. */
export function squareLabel(
  square: number,
  jump: { kind: 'ladder' | 'snake'; to: number } | null,
  seats: readonly number[],
): string {
  let text = `Square ${square}`
  if (jump?.kind === 'ladder') text += `, ladder up to ${jump.to}`
  if (jump?.kind === 'snake') text += `, snake down to ${jump.to}`
  if (seats.length > 0) {
    text += `, ${listOf(seats.map(seatLabel))} here`
  }
  return text
}
