import { coordinate, other } from './board'
import type { Game, Stone } from './game'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Stone | null
  kind: 'move' | 'note' | 'result'
  text: string
}

const NAME: Record<Stone, string> = { black: 'Black', white: 'White' }

/**
 * What happened between two states of a game: a stone, a pass, resigning, the
 * marking of dead stones starting or being called off, and the result. Marking
 * a chain is left out: it is a proposal until the score is accepted.
 */
export function changesBetween(before: Game, after: Game): Change[] {
  if (before === after) return []
  const side = before.turn
  const { result } = after

  if (result) {
    const winner = NAME[result.winner]
    if (result.kind === 'resign') {
      return [
        { side: other(result.winner), kind: 'move', text: 'Resigned' },
        { side: null, kind: 'result', text: `${winner} wins by resignation` },
      ]
    }
    const text =
      `${winner} wins by ${result.margin}: ` +
      `Black ${result.black}, White ${result.white}`
    return [{ side: null, kind: 'result', text }]
  }

  if (before.phase === 'marking') {
    if (after.phase !== 'play') return []
    return [{ side: null, kind: 'note', text: 'Play resumes' }]
  }

  const { last } = after
  if (last?.kind === 'place') {
    const taken = after.captures[side] - before.captures[side]
    const takes = taken > 0 ? `, takes ${taken}` : ''
    const text = coordinate(after.size, last.point) + takes
    return [{ side, kind: 'move', text }]
  }
  const changes: Change[] = [{ side, kind: 'move', text: 'Passed' }]
  if (after.phase === 'marking') {
    const text = 'Both passed. Marking dead stones'
    changes.push({ side: null, kind: 'note', text })
  }
  return changes
}
