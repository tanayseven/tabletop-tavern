import {
  MATCH_BOARDS,
  type Game,
  type Report,
  type Seat,
  type StrokeEvent,
} from './game'
import { COLOUR_NAME, type NameOf } from './text'
import { plural } from '../shared/text'

/** One line for the History section; `seat` is null when it is nobody's move. */
export type Change = {
  seat: Seat | null
  kind: 'move' | 'result'
  text: string
}

/** What the rules did about a stroke, said of the player who made it. */
function eventText(event: StrokeEvent, nameOf: NameOf): string | null {
  switch (event.kind) {
    case 'break-miss':
      return 'missed the pack'
    case 'break-passed':
      return `the break passes to ${nameOf(event.to)}`
    case 'striker-foul':
      return 'foul'
    case 'own-returned':
      return `${plural(event.count, 'coin')} returned`
    case 'queen-returned':
      return event.why === 'uncovered'
        ? 'queen not covered, returned'
        : 'queen returned'
    case 'queen-pending':
      return 'queen to be covered'
    case 'queen-covered':
      return 'queen covered'
    case 'penalty-paid':
      return 'penalty coin paid'
    case 'penalty-owed':
      return 'penalty coin owed'
    case 'debt-paid':
      return `${plural(event.count, 'owed coin')} paid`
    case 'last-coin-foul':
      return 'foul, last coin before the queen'
    case 'opponent-last-coin':
      return "the opponent's last coin, which loses the board"
    // The board's result is an entry of its own, and the ninth board says
    // what it is when it starts.
    case 'board-won':
    case 'deciding-board':
      return null
  }
}

/** "Pocketed 2 white, the queen: queen covered". */
function strokeText(game: Game, report: Report, nameOf: NameOf): string {
  const mine = COLOUR_NAME[game.colour[report.seat]].toLowerCase()
  const theirs =
    COLOUR_NAME[game.colour[report.seat === 0 ? 1 : 0]].toLowerCase()
  const pocketed: string[] = []
  if (report.own) pocketed.push(`${report.own} ${mine}`)
  if (report.opponent) pocketed.push(`${report.opponent} ${theirs}`)
  if (report.queen) pocketed.push('the queen')
  if (report.striker) pocketed.push('the striker')
  const events = report.events
    .map((event) => eventText(event, nameOf))
    .filter((text) => text !== null)
  const first = pocketed.length
    ? `Pocketed ${pocketed.join(', ')}`
    : 'Pocketed nothing'
  return events.length ? `${first}: ${events.join(', ')}` : first
}

/** What a stroke did, once every piece has stopped, and any win it brought. */
export function strokeChanges(game: Game, nameOf: NameOf): Change[] {
  const { last, boardOver, matchOver, scores } = game
  if (!last) return []
  const changes: Change[] = [
    { seat: last.seat, kind: 'move', text: strokeText(game, last, nameOf) },
  ]
  if (boardOver) {
    const { winner, points } = boardOver
    const text = `${nameOf(winner)} wins board ${game.boardNo}, ${plural(points, 'point')}`
    changes.push({ seat: null, kind: 'result', text })
  }
  if (matchOver) {
    const score = `${Math.max(...scores)} to ${Math.min(...scores)}`
    const text = `${nameOf(matchOver.winner)} wins the match ${score}`
    changes.push({ seat: null, kind: 'result', text })
  }
  return changes
}

/** The divider between one board of a match and the next. */
export function boardText(game: Game): string {
  return game.boardNo > MATCH_BOARDS
    ? `Board ${game.boardNo}, the decider`
    : `Board ${game.boardNo}`
}
