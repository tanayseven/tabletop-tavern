import {
  capturedBy,
  isDrop,
  squareName,
  type Game,
  type Move,
  type Side,
} from './game'
import { pieceName, resultText, SIDE_LABEL } from './text'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

function moveText({ position }: Game, move: Move): string {
  const to = squareName(move.to)
  if (isDrop(move)) return `Dropped a ${move.drop} on ${to}`
  const taken = capturedBy(position, move)
  return (
    `${capital(pieceName(position.board[move.from]!))} ` +
    `${squareName(move.from)}–${to}` +
    (taken ? `, takes ${pieceName(taken)}` : '') +
    (move.promote ? ', promotes' : '')
  )
}

/** The move in words, whether it gave check, and the result if it ended. */
export function changesFor(before: Game, move: Move, after: Game): Change[] {
  if (before === after) return []
  const result = after.status
  const check = result.kind === 'in-progress' && result.check ? ', check' : ''
  const changes: Change[] = [
    {
      side: before.position.turn,
      kind: 'move',
      text: moveText(before, move) + check,
    },
  ]
  const ended = resultText(result, (side) => SIDE_LABEL[side])
  if (ended) {
    const text = ended.replace(/[.!]$/, '')
    changes.push({ side: null, kind: 'result', text })
  }
  return changes
}
