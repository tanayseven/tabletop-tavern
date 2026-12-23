import { digitText } from '../shared/hud/digit'
import { valueAt, type Game } from './game'
import { columnOf, rowOf } from './puzzle'

/** What entering or erasing at `cell` did. A clash is left to the board. */
export function changeText(before: Game, after: Game, cell: number): string {
  return digitText(
    rowOf(cell),
    columnOf(cell),
    valueAt(before, cell),
    valueAt(after, cell),
  )
}
