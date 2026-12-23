import { boxName, isOver, leaders, total, type Game } from './game'
import { listNames, type NameOf } from './text'

/** One line for the History section; `seat` is null when it is nobody's move. */
export type Change = {
  seat: number | null
  kind: 'move' | 'result'
  text: string
}

/**
 * What happened between two consecutive states of a game: a roll, a box
 * filled, the end. Changing which dice are held is not an event of its own;
 * the next roll says what was kept.
 */
export function changesBetween(
  before: Game,
  after: Game,
  nameOf: NameOf,
): Change[] {
  const seat = before.turn
  if (after.rolls > before.rolls) {
    const kept = before.dice.filter((_, i) => before.held[i])
    const rolled = after.dice.filter((_, i) => !before.held[i])
    const text = kept.length
      ? `Kept ${kept.join(' ')}, rolled ${rolled.join(' ')}`
      : `Rolled ${rolled.join(' ')}`
    return [{ seat, kind: 'move', text }]
  }

  const { last } = after
  if (!last || last === before.last) return []
  const changes: Change[] = [
    { seat, kind: 'move', text: `${last.points} in ${boxName(last.box)}` },
  ]
  if (isOver(after)) {
    changes.push({
      seat: null,
      kind: 'result',
      text: resultText(after, nameOf),
    })
  }
  return changes
}

function resultText(game: Game, nameOf: NameOf): string {
  const top = leaders(game)
  const points = total(game.sheets[top[0]])
  if (game.sheets.length === 1) return `Final score ${points}`
  return top.length === 1
    ? `${nameOf(top[0])} wins with ${points}`
    : `Shared win: ${listNames(top.map(nameOf))} with ${points} each`
}
