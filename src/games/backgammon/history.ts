import { plural } from '../shared/text'
import type { Game, PlayedStep, Side } from './game'

/** One line for the History section; `side` is null when neither side acted. */
export type Change = {
  side: Side | null
  kind: 'move' | 'undo' | 'note' | 'result'
  text: string
}

const NAME: Record<Side, string> = { light: 'Light', dark: 'Dark' }
const RESULT = ['', 'a single game', 'a gammon', 'a backgammon']

/**
 * What happened between two consecutive states of a game: a roll, the steps
 * just played, a step taken back, the result. `steps` words a run of steps in
 * the numbers printed on the board.
 */
export function changesBetween(
  before: Game,
  after: Game,
  steps: (side: Side, played: readonly PlayedStep[]) => string,
): Change[] {
  if (before === after) return []
  const { last } = after

  if (before.phase === 'opening') {
    if (last?.kind === 'opening-tie') {
      const text = `Opening roll: both rolled ${last.die}`
      return [{ side: null, kind: 'note', text }]
    }
    if (last?.kind !== 'opening') return []
    const text = `Opening roll: Light ${last.light}, Dark ${last.dark}. ${NAME[last.first]} starts`
    return [{ side: null, kind: 'note', text }]
  }

  const side = before.turn
  if (side === null) return []

  if (before.phase === 'roll') {
    const stuck = after.phase === 'roll' ? ', no legal move' : ''
    const text = `Rolled ${after.roll?.join('-')}${stuck}`
    return [{ side, kind: 'move', text }]
  }

  const count = before.played.length
  if (after.phase === 'move' && after.played.length < count) {
    const back = steps(side, before.played.slice(after.played.length))
    return [{ side, kind: 'undo', text: `Took back ${back}` }]
  }

  // A finished turn clears `played`, but its event keeps the whole of it.
  const passed = after.phase === 'roll' && last?.kind === 'played' ? last : null
  const played = passed ? passed.steps : after.played
  const unused = passed?.unused.length
    ? `, no move for the ${passed.unused.join(' and ')}`
    : ''
  const changes: Change[] = [
    { side, kind: 'move', text: steps(side, played.slice(count)) + unused },
  ]
  if (after.result) {
    const { winner, points } = after.result
    const text = `${NAME[winner]} wins ${RESULT[points]}, ${plural(points, 'point')}`
    changes.push({ side: null, kind: 'result', text })
  }
  return changes
}
