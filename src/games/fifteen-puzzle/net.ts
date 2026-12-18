import { soloNetGame } from '../../lib/net/solo'
import {
  arrow,
  CELLS,
  isSolved,
  LEVELS,
  newGame,
  tap,
  type Direction,
  type Game,
  type Level,
} from './game'

/**
 * The Fifteen Puzzle online, through soloNetGame: in a race everyone gets the
 * same deal, in co-op everyone slides tiles on one board. Nothing is hidden,
 * so the view is the whole game.
 */

export type Action =
  { type: 'tap'; index: number } | { type: 'arrow'; direction: Direction }

const DIRECTIONS: readonly string[] = ['left', 'right', 'up', 'down']

export function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (
    a.type === 'tap' &&
    Number.isInteger(a.index) &&
    (a.index as number) >= 0 &&
    (a.index as number) < CELLS
  ) {
    return { type: 'tap', index: a.index as number }
  }
  if (
    a.type === 'arrow' &&
    typeof a.direction === 'string' &&
    DIRECTIONS.includes(a.direction)
  ) {
    return { type: 'arrow', direction: a.direction as Direction }
  }
  return null
}

/** Tiles sitting on their home cell, out of fifteen. */
export function tilesHome(game: Game): number {
  return game.tiles.filter((tile, i) => tile !== null && tile === i + 1).length
}

const levelOf = (id: string | undefined): Level =>
  LEVELS.find((level) => level.id === id)?.id ?? 'easy'

export const fifteenPuzzle = soloNetGame<Game>({
  options: [
    {
      id: 'level',
      label: 'Difficulty',
      choices: LEVELS.map(({ id, label }) => ({ id, label })),
    },
  ],

  init: (rng, options) => newGame(levelOf(options.level), rng),

  apply(game, raw) {
    const action = parse(raw)
    if (!action) return null
    const next =
      action.type === 'tap'
        ? tap(game, action.index)
        : arrow(game, action.direction)
    return next === game ? null : next
  },

  progress: (game) => tilesHome(game) / (CELLS - 1),

  finished: (game) => (isSolved(game.tiles) ? 'won' : null),
})
