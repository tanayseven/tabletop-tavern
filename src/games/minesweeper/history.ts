import { plural } from '../shared/text'
import { columnOf, flagCount, rowOf, type Game } from './game'

function place(game: Game, index: number): string {
  return `row ${rowOf(game, index) + 1}, column ${columnOf(game, index) + 1}`
}

/**
 * What acting on the cell at `index` did, in terms of what the player can now
 * see: a hidden mine is never mentioned, only one that has just gone off.
 */
export function changeText(before: Game, after: Game, index: number): string {
  const at = place(after, index)
  if (after.status === 'lost') {
    return `Hit a mine at ${place(after, after.exploded ?? index)}`
  }
  const opened = after.revealed.filter(
    (r, i) => r && !before.revealed[i],
  ).length
  if (opened === 0) {
    return `${flagCount(after) > flagCount(before) ? 'Flagged' : 'Unflagged'} ${at}`
  }
  if (before.revealed[index]) {
    return `Opened around ${at}: ${plural(opened, 'cell')}`
  }
  return opened === 1 && after.numbers[index] > 0
    ? `Opened ${at}: a ${after.numbers[index]}`
    : `Opened ${at}: ${plural(opened, 'cell')}`
}
