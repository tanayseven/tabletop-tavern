import { pointName, type Game, type Stone } from './game'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Stone | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Stone, string> = { black: 'Black', white: 'White' }

/** What the stone placed between `before` and `after` did, for the log. */
export function changesBetween(before: Game, after: Game): Change[] {
  if (before === after || after.lastMove === null) return []
  const text = pointName(after.lastMove)
  const changes: Change[] = [{ side: before.turn, kind: 'move', text }]

  const result = after.status
  if (result.kind === 'won') {
    const won = `${NAME[result.winner]} wins, five in a row`
    changes.push({ side: null, kind: 'result', text: won })
  }
  if (result.kind === 'draw') {
    const full = 'Draw, the board is full'
    changes.push({ side: null, kind: 'result', text: full })
  }
  return changes
}
