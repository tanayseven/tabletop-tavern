import { columnOf, rowOf, type Game } from './game'

/** One slide, of up to three tiles in a line, from the boards either side. */
export function slideText(before: Game, after: Game): string {
  const moved = before.tiles.filter(
    (tile, i): tile is number => tile !== null && after.tiles[i] !== tile,
  )
  const from = before.tiles.indexOf(moved[0])
  const to = after.tiles.indexOf(moved[0])
  const way =
    rowOf(from) === rowOf(to)
      ? columnOf(to) < columnOf(from)
        ? 'left'
        : 'right'
      : to < from
        ? 'up'
        : 'down'
  const names =
    moved.length === 1
      ? `${moved[0]}`
      : `${moved.slice(0, -1).join(', ')} and ${moved.at(-1)}`
  return `Slid ${names} ${way}`
}
