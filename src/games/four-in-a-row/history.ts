import { columnOf, status, type Game, type Side } from './game'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Side, string> = { solid: 'Solid', ring: 'Ring' }

/** What the drop from `before` to `after` did, in the words for the log. */
export function changesBetween(before: Game, after: Game): Change[] {
  if (before === after || after.lastMove === null) return []
  const text = `Column ${columnOf(after.lastMove) + 1}`
  const changes: Change[] = [{ side: before.turn, kind: 'move', text }]

  const result = status(after)
  if (result.kind === 'won') {
    const won = `${NAME[result.winner]} wins, four in a row`
    changes.push({ side: null, kind: 'result', text: won })
  }
  if (result.kind === 'draw') {
    const full = 'Draw, the board is full'
    changes.push({ side: null, kind: 'result', text: full })
  }
  return changes
}
