import {
  crowns,
  squareName,
  status,
  type Game,
  type Move,
  type Side,
} from './game'
import { DRAW_TEXT, winText } from './text'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Side, string> = { dark: 'Dark', light: 'Light' }

/** A whole move, every jump of it, as one line; then the result if it ended. */
export function changesFor(before: Game, move: Move, after: Game): Change[] {
  if (before === after) return []
  const route = [move.from, ...move.path].map(squareName).join('–')
  const takes = move.captures.length ? `, takes ${move.captures.length}` : ''
  const crowned = crowns(before, move) ? ', crowned' : ''
  const text = route + takes + crowned
  const changes: Change[] = [{ side: before.turn, kind: 'move', text }]

  const result = status(after)
  if (result.kind === 'won') {
    const won = `${NAME[result.winner]} wins. ${winText(result)}`
    changes.push({ side: null, kind: 'result', text: won })
  }
  if (result.kind === 'draw') {
    changes.push({ side: null, kind: 'result', text: DRAW_TEXT })
  }
  return changes
}
