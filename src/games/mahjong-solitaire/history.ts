import { plural } from '../shared/text'
import { geometry, phase, tilesLeft, type Game } from './game'
import { faceInfo } from './tiles'

/** The last thing done to `game`: a pair taken or a shuffle. */
function lastText(game: Game): string {
  const last = game.history[game.history.length - 1]
  if (last.kind === 'shuffle') return 'Shuffled the tiles'
  const [a, b] = [faceInfo(last.fa).name, faceInfo(last.fb).name]
  return a === b ? `Removed a pair of ${a}` : `Removed ${a} and ${b}`
}

/** An action's effect on the table, or null if it moved nothing. */
export function changeOf(
  before: Game,
  after: Game,
): { kind: 'move' | 'undo'; text: string } | null {
  const steps = after.history.length - before.history.length
  if (steps === 0) return null
  if (steps < 0) return { kind: 'undo', text: `Took back: ${lastText(before)}` }
  const text = lastText(after)
  return {
    kind: 'move',
    text:
      after.shufflesLeft < before.shufflesLeft
        ? `${text}, ${plural(after.shufflesLeft, 'shuffle')} left`
        : text,
  }
}

/** How the deal ended, or null while it is still being played. */
export function endText(game: Game): string | null {
  switch (phase(game)) {
    case 'won':
      return `Cleared all ${geometry(game).size} tiles`
    case 'over':
      return `No pairs or shuffles left: ${plural(tilesLeft(game), 'tile')} remain`
    case 'playing':
      return null
  }
}
