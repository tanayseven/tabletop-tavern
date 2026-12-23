import { describe, expect, it } from 'vitest'
import { gameOf, tap, toggleFlag } from './game'
import { changeText } from './history'

// A 4x4 board with one mine, in the top left corner.
const board = () =>
  gameOf(
    { width: 4, height: 4 },
    Array.from({ length: 16 }, (_, i) => i === 0),
  )

describe('Minesweeper history', () => {
  it('says how many cells a reveal opened, or its number', () => {
    const before = board()
    expect(changeText(before, tap(before, 5, 'reveal'), 5)).toBe(
      'Opened row 2, column 2: a 1',
    )
    const wide = tap(before, 5, 'reveal')
    expect(changeText(wide, tap(wide, 15, 'reveal'), 15)).toMatch(
      /^Opened row 4, column 4: \d+ cells$/,
    )
  })

  it('logs flags going up and down', () => {
    const before = board()
    const up = toggleFlag(before, 3)
    expect(changeText(before, up, 3)).toBe('Flagged row 1, column 4')
    expect(changeText(up, toggleFlag(up, 3), 3)).toBe(
      'Unflagged row 1, column 4',
    )
  })

  it('names a mine only once it has gone off', () => {
    const before = tap(board(), 5, 'reveal')
    expect(changeText(before, tap(before, 0, 'reveal'), 0)).toBe(
      'Hit a mine at row 1, column 1',
    )
    // A wrong flag, then opening around the 1: it is the mine that is named.
    const flagged = toggleFlag(before, 1)
    expect(changeText(flagged, tap(flagged, 5, 'reveal'), 5)).toBe(
      'Hit a mine at row 1, column 1',
    )
  })
})
