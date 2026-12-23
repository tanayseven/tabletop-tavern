import {
  BREAK_ATTEMPTS,
  MATCH_BOARDS,
  onBoard,
  seatOf,
  type Colour,
  type Game,
  type Report,
  type Seat,
  type StrokeEvent,
} from './game'
import { plural } from '../shared/text'

/**
 * Everything the status line, score panel and screen reader say, kept out of
 * the component so the wording can be tested without rendering it. Seats are
 * named by a function the caller supplies, since whether a seat is a person
 * or the computer is setup, not rules.
 */

export type NameOf = (seat: Seat) => string

export const COLOUR_NAME: Record<Colour, string> = { W: 'White', B: 'Black' }

/** "Player 1 (White)". */
export function seatName(game: Game, seat: Seat, nameOf: NameOf): string {
  return `${nameOf(seat)} (${COLOUR_NAME[game.colour[seat]]})`
}

function possessive(name: string): string {
  return `${name}’s`
}

function eventText(
  game: Game,
  report: Report,
  event: StrokeEvent,
  nameOf: NameOf,
): string {
  const who = nameOf(report.seat)
  const mine = COLOUR_NAME[game.colour[report.seat]].toLowerCase()
  switch (event.kind) {
    case 'break-miss':
      return `Missed the pack: break attempt ${event.next} of ${BREAK_ATTEMPTS}.`
    case 'break-passed':
      return event.after === 'misses'
        ? `Three missed breaks: ${nameOf(event.to)} breaks now.`
        : `${nameOf(event.to)} breaks now.`
    case 'striker-foul':
      return 'Foul: the striker went in.'
    case 'own-returned':
      return event.count === 1
        ? `The ${mine} coin pocketed with it comes back.`
        : `The ${mine} coins pocketed with it come back.`
    case 'queen-returned':
      return event.why === 'early'
        ? 'Too early for the queen: it comes back to the centre.'
        : event.why === 'uncovered'
          ? 'The queen was not covered and comes back to the centre.'
          : 'The queen comes back to the centre.'
    case 'queen-pending':
      return `${who} must cover the queen with the next stroke.`
    case 'queen-covered':
      return event.atOnce
        ? 'The queen is covered at once.'
        : `${who} covers the queen.`
    case 'penalty-paid':
      return `One of ${possessive(who)} pocketed coins goes back to the centre as a penalty.`
    case 'penalty-owed':
      return `${who} has no pocketed coin to give, so a penalty coin is owed.`
    case 'debt-paid':
      return `The owed penalty takes ${
        event.count === 1 ? 'that coin' : `${event.count} coins`
      } back to the centre.`
    case 'last-coin-foul':
      return 'Foul: last coin pocketed before the queen was covered. It comes back with a penalty coin.'
    case 'opponent-last-coin': {
      const theirs = COLOUR_NAME[game.colour[report.seat === 0 ? 1 : 0]]
      return `Pocketing the last ${theirs.toLowerCase()} coin loses the board.`
    }
    case 'board-won':
      return `${nameOf(event.winner)} wins board ${game.boardNo} and scores ${event.points}.`
    case 'deciding-board':
      return 'Level after eight boards: one deciding board.'
  }
}

/** What the last stroke pocketed, then everything the rules did about it. */
export function reportText(game: Game, report: Report, nameOf: NameOf): string {
  const mine = game.colour[report.seat]
  const theirs = game.colour[report.seat === 0 ? 1 : 0]
  const parts: string[] = []
  if (report.own) parts.push(`${report.own} ${COLOUR_NAME[mine].toLowerCase()}`)
  if (report.opponent) {
    parts.push(`${report.opponent} ${COLOUR_NAME[theirs].toLowerCase()}`)
  }
  if (report.queen) parts.push('the queen')
  if (report.striker) parts.push('the striker')
  const who = nameOf(report.seat)
  const first = parts.length
    ? `${who} pocketed ${parts.join(', ')}.`
    : `${who} pocketed nothing.`
  return [
    first,
    ...report.events.map((e) => eventText(game, report, e, nameOf)),
  ].join(' ')
}

export interface Prompt {
  /** The computer is choosing its shot. */
  thinking: boolean
  /** The striker, where the player has put it, would sit on a coin. */
  blocked: boolean
}

/**
 * The status line: the last stroke's result followed by whose turn it is, or
 * how the board or match ended. While pieces move it says only that, so the
 * result is announced once, when everything has stopped.
 */
export function statusText(
  game: Game,
  nameOf: NameOf,
  prompt: Prompt = { thinking: false, blocked: false },
): string {
  if (game.stroke) return 'Pieces moving…'
  const last = game.last ? reportText(game, game.last, nameOf) : ''
  if (game.matchOver) {
    const { winner, afterEight } = game.matchOver
    const hi = Math.max(...game.scores)
    const lo = Math.min(...game.scores)
    return `${last} ${nameOf(winner)} wins the match ${hi} to ${lo}${
      afterEight ? ' after eight boards' : ''
    }.`.trim()
  }
  if (game.boardOver) return last
  const verb = game.breakDone ? 'to strike' : 'to break'
  const parts = [last, `${seatName(game, game.turn, nameOf)} ${verb}.`]
  if (!game.breakDone) {
    parts.push(`Break attempt ${game.breakAttempts + 1} of ${BREAK_ATTEMPTS}.`)
  }
  if (game.queen.state === 'pending' && game.queen.by === game.turn) {
    parts.push('Cover the queen with this stroke.')
  }
  if (prompt.thinking) parts.push('The computer is lining up a shot…')
  else if (prompt.blocked) {
    parts.push('The striker would sit on a coin: move it along the baseline.')
  }
  return parts.filter(Boolean).join(' ')
}

/** "Board 3 of 8 · Player 1 7, Player 2 4". */
export function matchText(game: Game, nameOf: NameOf): string {
  const board =
    game.boardNo > MATCH_BOARDS
      ? `Board ${game.boardNo} (deciding)`
      : `Board ${game.boardNo} of ${MATCH_BOARDS}`
  return `${board} · ${nameOf(0)} ${game.scores[0]}, ${nameOf(1)} ${game.scores[1]}`
}

/** Where the queen is, and any penalties owed. */
function queenAndDebts(game: Game, nameOf: NameOf): [string, ...string[]] {
  const q = game.queen
  const queen =
    q.state === 'board'
      ? 'queen on the board'
      : q.state === 'pending'
        ? `queen pocketed by ${nameOf(q.by)}, not yet covered`
        : `queen covered by ${nameOf(q.by)}`
  const owed = ([0, 1] as const)
    .filter((s) => game.due[s] > 0)
    .map((s) => `${nameOf(s)} owes ${plural(game.due[s], 'penalty coin')}`)
  return [queen, ...owed]
}

/** The same without the coin counts, for a screen that has them elsewhere. */
export function queenText(game: Game, nameOf: NameOf): string {
  const [queen, ...owed] = queenAndDebts(game, nameOf)
  return [queen[0].toUpperCase() + queen.slice(1), ...owed].join(' · ')
}

/** Every set counted in words, the queen, and any penalties owed. */
export function piecesText(game: Game, nameOf: NameOf): string {
  const set = (c: Colour) =>
    `${COLOUR_NAME[c]} ${onBoard(game, c)} (${nameOf(seatOf(game, c))})`
  const [queen, ...owed] = queenAndDebts(game, nameOf)
  return [`On the board: ${set('W')}, ${set('B')}, ${queen}`, ...owed].join(
    ' · ',
  )
}

/** "straight ahead" or "16.5° left". */
export function aimWords(angle: number): string {
  if (Math.abs(angle) < 0.05) return 'straight ahead'
  return `${Math.abs(angle).toFixed(1)}° ${angle < 0 ? 'left' : 'right'}`
}
