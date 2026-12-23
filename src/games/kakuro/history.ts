import { digitText } from '../shared/hud/digit'
import { columnOf, rowOf, type Game } from './game'

/** What entering or erasing at `square` did. A clash is left to the board. */
export function changeText(before: Game, after: Game, square: number): string {
  return digitText(
    rowOf(after, square),
    columnOf(after, square),
    before.entries[square],
    after.entries[square],
  )
}
