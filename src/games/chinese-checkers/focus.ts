import { HOLES, ROW_COUNT } from './game'

/**
 * Keyboard movement around the star. Arrow keys only come in four directions
 * and a hole has six neighbours, so Left and Right follow the row and Up and
 * Down go to the nearest hole in the row above or below.
 *
 * On a tie -- the usual case, with two diagonal neighbours equally close -- Up
 * leans right and Down leans left, so Up then Down comes back to where it
 * started instead of drifting across the board.
 */
export type Arrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'

export function isArrow(key: string): key is Arrow {
  return (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown'
  )
}

/** The hole an arrow key moves focus to; `index` itself at an edge. */
export function holeTowards(index: number, key: Arrow): number {
  const { row, column } = HOLES[index]

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const wanted = column + (key === 'ArrowLeft' ? -2 : 2)
    const found = HOLES.findIndex((h) => h.row === row && h.column === wanted)
    return found < 0 ? index : found
  }

  const targetRow = row + (key === 'ArrowUp' ? -1 : 1)
  if (targetRow < 1 || targetRow > ROW_COUNT) return index
  const lean = key === 'ArrowUp' ? 1 : -1

  let best = index
  let bestScore = Infinity
  HOLES.forEach((h, i) => {
    if (h.row !== targetRow) return
    // Distance first; the tiny lean only ever breaks an exact tie.
    const score =
      Math.abs(h.column - column) - lean * (h.column - column) * 1e-3
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  })
  return best
}
