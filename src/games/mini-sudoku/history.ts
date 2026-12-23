import { digitText } from '../shared/hud/digit'
import type { Game } from './game'

/** What entering or erasing at `cell` did. A clash is left to the board. */
export function changeText(before: Game, after: Game, cell: number): string {
  return digitText(
    after.shape.rowOf[cell],
    after.shape.colOf[cell],
    before.cells[cell],
    after.cells[cell],
  )
}
