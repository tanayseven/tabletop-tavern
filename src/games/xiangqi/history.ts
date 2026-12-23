import { other, pointName, type Game, type Move, type Side } from './game'
import { DRAW_TEXT } from './text'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Side, string> = { red: 'Red', black: 'Black' }
const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

/** The move in words, whether it gave check, and the result if it ended. */
export function changesFor(before: Game, move: Move, after: Game): Change[] {
  if (before === after) return []
  const result = after.status
  const taken = before.board[move.to]
  const text =
    `${capital(before.board[move.from]!.type)} ` +
    `${pointName(move.from)}–${pointName(move.to)}` +
    (taken ? `, takes ${taken.type}` : '') +
    (result.kind === 'in-progress' && result.check ? ', check' : '')
  const changes: Change[] = [{ side: before.turn, kind: 'move', text }]

  if (result.kind === 'won') {
    const loser = NAME[other(result.winner)]
    const why = {
      checkmate: 'Checkmate',
      'no-moves': `${loser} has no legal move`,
      perpetual: `Perpetual check by ${loser}`,
    }[result.reason]
    const won = `${why}. ${NAME[result.winner]} wins`
    changes.push({ side: null, kind: 'result', text: won })
  }
  if (result.kind === 'draw') {
    const drawn = DRAW_TEXT[result.reason].replace(/\.$/, '')
    changes.push({ side: null, kind: 'result', text: drawn })
  }
  return changes
}
