import type { Player } from '../shared/grid3'
import { boardStatus, matchStatus, type Game } from './game'
import { POSITIONS } from './UltimateBoard.svelte'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Player | null
  kind: 'move' | 'note' | 'result'
  text: string
}

/** What the move from `before` to `after` did, in the words for the log. */
export function changesBetween(before: Game, after: Game): Change[] {
  const move = after.lastMove
  if (before === after || !move) return []

  const name = POSITIONS[move.board]
  let text = `${name[0].toUpperCase()}${name.slice(1)} board: ${POSITIONS[move.cell]}`
  const small = boardStatus(after, move.board)
  if (small.kind === 'won') text += ', wins the board'
  if (small.kind === 'draw') text += ', board drawn'
  const changes: Change[] = [{ side: before.turn, kind: 'move', text }]

  const match = matchStatus(after)
  if (match.kind === 'won') {
    const won = `${match.winner} wins the match`
    changes.push({ side: null, kind: 'result', text: won })
  }
  if (match.kind === 'draw') {
    changes.push({ side: null, kind: 'result', text: "It's a draw" })
  }
  return changes
}
