import {
  fileOf,
  squareName,
  status,
  type Game,
  type Move,
  type Side,
} from './game'
import { DRAW_TEXT } from './text'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Side, string> = { light: 'Light', dark: 'Dark' }
const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

function moveText({ position }: Game, { from, to, promotion }: Move): string {
  const { type } = position.board[from]!
  const across = fileOf(to) - fileOf(from)
  if (type === 'king' && Math.abs(across) === 2) {
    return across > 0 ? 'Castles kingside' : 'Castles queenside'
  }
  // A pawn that moves sideways onto an empty square took one in passing.
  const taken =
    position.board[to]?.type ??
    (type === 'pawn' && across !== 0 ? 'pawn in passing' : null)
  return (
    `${capital(type)} ${squareName(from)}–${squareName(to)}` +
    (taken ? `, takes ${taken}` : '') +
    (promotion ? `, becomes a ${promotion}` : '')
  )
}

/** The move in words, whether it gave check, and the result if it ended. */
export function changesFor(before: Game, move: Move, after: Game): Change[] {
  if (before === after) return []
  const result = status(after)
  const check = result.kind === 'in-progress' && result.check ? ', check' : ''
  const changes: Change[] = [
    {
      side: before.position.turn,
      kind: 'move',
      text: moveText(before, move) + check,
    },
  ]
  if (result.kind === 'checkmate') {
    const text = `Checkmate. ${NAME[result.winner]} wins`
    changes.push({ side: null, kind: 'result', text })
  }
  if (result.kind === 'draw') {
    const text = DRAW_TEXT[result.reason].replace(/\.$/, '')
    changes.push({ side: null, kind: 'result', text })
  }
  return changes
}
