import { HOLES } from './course'
import { holeOf, MAX_STROKES, type Game, type GameEvent } from './game'
import { resultText, vsPar } from './text'

/** One line for the History section; `player` is null for a hole or the end. */
export type Change = {
  player: number | null
  kind: 'move' | 'note' | 'result'
  text: string
}

/** The divider that opens a hole: "Hole 2, Dogleg, par 3". */
export function holeText(game: Game): string {
  const hole = holeOf(game)
  return `Hole ${game.hole + 1}, ${hole.name}, par ${hole.par}`
}

/**
 * How a stroke ended, from the events of the frame it ended in. `before` is
 * the game that frame started from, so it still has the stroke's number.
 */
export function changesFrom(
  before: Game,
  after: Game,
  events: readonly GameEvent[],
  name: (player: number) => string,
): Change[] {
  const changes: Change[] = []
  const add = (player: number | null, kind: Change['kind'], text: string) =>
    changes.push({ player, kind, text })
  const stroke = `Stroke ${before.strokes}`

  for (const event of events) {
    switch (event.kind) {
      case 'holed': {
        const par = HOLES[before.holes[event.hole]].par
        const text =
          event.score === 1
            ? `Hole in one, ${vsPar(1 - par)}`
            : `Holed out in ${event.score}, ${vsPar(event.score - par)}`
        add(event.player, 'move', text)
        break
      }
      case 'water':
        add(event.player, 'move', `${stroke}: in the water, one penalty stroke`)
        break
      case 'stopped':
        add(event.player, 'move', `${stroke}: missed the cup`)
        break
      case 'pickup': {
        const score = after.scores[event.player][event.hole]
        const text = `Picked up after ${MAX_STROKES} strokes, scores ${score}`
        add(event.player, 'move', text)
        break
      }
      case 'hole-end':
        if (after.phase !== 'over') add(null, 'note', holeText(after))
        break
      case 'over':
        add(null, 'result', resultText(after, name).replace(/\.$/, ''))
        break
    }
  }
  return changes
}
