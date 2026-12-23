import {
  choiceScore,
  chosenIndices,
  other,
  outcome,
  type Game,
  type Seat,
} from './game'
import { points, type Names } from './text'

/** One line for the History section; `seat` is null when it is nobody's move. */
export type Change = {
  seat: Seat | null
  kind: 'move' | 'result'
  text: string
}

/**
 * What a roll or a bank did, including the dice set aside for it. Choosing
 * dice is not an event of its own: until the next roll it can be changed.
 */
export function changesBetween(
  before: Game,
  after: Game,
  names: Names,
): Change[] {
  const { last } = after
  if (last === before.last || last.kind === 'start') return []
  const kept = chosenIndices(before).map((i) => before.dice[i].face)
  const keeping = kept.length
    ? `Kept ${kept.join(' ')} for ${points(choiceScore(before) ?? 0)}`
    : ''

  let text: string
  if (last.kind === 'banked') {
    text = `${keeping}, banked ${points(last.points)}`
  } else {
    const faces = last.faces.join(' ')
    const hot = last.kind === 'rolled' && last.hot
    const rolled = hot ? `hot dice, rolled ${faces}` : `rolled ${faces}`
    text = keeping ? `${keeping}, ${rolled}` : `Rolled ${faces}`
    if (last.kind === 'farkle') {
      text += last.lost > 0 ? `. Farkle, lost ${points(last.lost)}` : '. Farkle'
    }
  }

  const changes: Change[] = [{ seat: last.seat, kind: 'move', text }]
  const result = outcome(after)
  if (result.kind === 'won') {
    const { winner } = result
    const score = `${points(after.scores[winner])} to ${points(after.scores[other(winner)])}`
    changes.push({
      seat: null,
      kind: 'result',
      text: `${names[winner]} wins, ${score}`,
    })
  } else if (result.kind === 'draw') {
    const text = `Draw at ${points(after.scores[0])} each`
    changes.push({ seat: null, kind: 'result', text })
  }
  return changes
}
