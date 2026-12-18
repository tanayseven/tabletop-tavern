import { soloNetGame } from '../../lib/net/solo'
import {
  DIRECTIONS,
  move,
  newGame,
  TARGET,
  type Direction,
  type Game,
} from './game'

/**
 * Merge Tiles online, through soloNetGame. Every new tile comes from the
 * board's own random stream, so racers who slide the same way see the same
 * tiles land. The first 2048 ends the board as a win (there is no Keep Going
 * online); a board with no move left ends as a loss.
 */

export interface Action {
  type: 'slide'
  direction: Direction
}

export function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (
    a.type === 'slide' &&
    typeof a.direction === 'string' &&
    (DIRECTIONS as readonly string[]).includes(a.direction)
  ) {
    return { type: 'slide', direction: a.direction as Direction }
  }
  return null
}

/** The largest tile on the board. */
export function bestTile(game: Game): number {
  return Math.max(0, ...game.cells.map((cell) => cell ?? 0))
}

/**
 * How far towards 2048, in doublings: a board of 2s is at 0, a 1024 at 0.9,
 * a 2048 at 1. Score would favour a long game; this favours the goal.
 */
export function towardsTarget(game: Game): number {
  const best = bestTile(game)
  if (best < 2) return 0
  return Math.min(1, (Math.log2(best) - 1) / (Math.log2(TARGET) - 1))
}

export const mergeTiles = soloNetGame<Game>({
  init: (rng) => newGame(rng),

  apply(game, raw, rng) {
    const action = parse(raw)
    if (!action) return null
    const next = move(game, action.direction, rng)
    return next === game ? null : next
  },

  progress: towardsTarget,

  finished(game) {
    if (game.won) return 'won'
    return game.phase === 'over' ? 'lost' : null
  },
})
