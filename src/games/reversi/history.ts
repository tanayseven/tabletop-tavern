import {
  counts,
  flipsFor,
  other,
  squareName,
  status,
  type Game,
  type Side,
} from './game'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Side, string> = { dark: 'Dark', light: 'Light' }

/** The disc placed, any turn it cost the other side, and the result. */
export function changesBetween(before: Game, after: Game): Change[] {
  const square = after.lastMove
  if (before === after || square === null) return []
  const flips = flipsFor(before.board, square, before.turn).length
  const text = `${squareName(square)}, flips ${flips}`
  const changes: Change[] = [{ side: before.turn, kind: 'move', text }]

  const result = status(after)
  if (result.kind === 'over') {
    const tally = counts(after.board)
    const { winner } = result
    const end = winner
      ? `${NAME[winner]} wins, ${tally[winner]} to ${tally[other(winner)]}`
      : `Draw, ${tally.dark} to ${tally.light}`
    changes.push({ side: null, kind: 'result', text: end })
  } else if (after.passed) {
    const pass = 'Passes, no legal move'
    changes.push({ side: after.passed, kind: 'move', text: pass })
  }
  return changes
}
