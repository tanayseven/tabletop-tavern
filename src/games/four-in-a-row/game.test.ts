import { describe, expect, it } from 'vitest'
import {
  CELL_COUNT,
  cellAt,
  discCount,
  drop,
  emptyGame,
  indexOf,
  legalColumns,
  replay,
  ROWS,
  status,
} from './game'

/**
 * Positions are built by replaying columns (0 = column 1) from an empty board,
 * exactly as the doc's test-case presets are, so each one is reachable.
 */

/** 41 discs, no line, one space left at the top of column 6. */
const DRAW_41 = [
  0, 2, 4, 4, 2, 0, 1, 2, 1, 0, 4, 3, 4, 0, 4, 2, 0, 0, 3, 2, 1, 3, 3, 4, 6, 3,
  2, 1, 3, 6, 5, 5, 6, 6, 1, 1, 6, 6, 5, 5, 5,
]

/** 41 discs, no line, and Ring completes one with the last space (column 5). */
const LAST_WIN_41 = [
  2, 0, 4, 0, 2, 3, 2, 3, 0, 5, 1, 5, 3, 6, 4, 6, 6, 5, 6, 1, 6, 3, 3, 3, 5, 5,
  0, 6, 0, 0, 4, 2, 2, 5, 2, 4, 4, 1, 1, 1, 1,
]

describe('dropping discs', () => {
  it('starts empty, with the starting side to move', () => {
    const game = emptyGame('ring')
    expect(game.cells.every((cell) => cell === null)).toBe(true)
    expect(game.turn).toBe('ring')
    expect(status(game)).toEqual({ kind: 'in-progress' })
  })

  it('lands a disc in the lowest empty space of its column', () => {
    const game = drop(replay('solid', [3, 3]), 3)
    expect(cellAt(game.cells, 3, 0)).toBe('solid')
    expect(cellAt(game.cells, 3, 1)).toBe('ring')
    expect(cellAt(game.cells, 3, 2)).toBe('solid')
    expect(cellAt(game.cells, 3, 3)).toBe(null)
    expect(game.turn).toBe('ring')
    expect(game.lastMove).toBe(indexOf(3, 2))
  })

  it('refuses a full column, and the turn does not pass', () => {
    const full = replay('solid', [0, 0, 0, 0, 0, 0])
    expect(full.turn).toBe('solid')
    expect(drop(full, 0)).toBe(full)
    expect(legalColumns(full)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('takes exactly six discs in each column, no more', () => {
    const five = replay('solid', [0, 0, 0, 0, 0])
    const six = drop(five, 0)
    expect(six).not.toBe(five)
    expect(cellAt(six.cells, 0, ROWS - 1)).toBe('ring')
    expect(six.turn).toBe('solid')
    expect(drop(six, 0)).toBe(six)
  })

  it('ignores a column off the board', () => {
    const game = emptyGame()
    expect(drop(game, -1)).toBe(game)
    expect(drop(game, 7)).toBe(game)
    expect(drop(game, 1.5)).toBe(game)
  })

  it('never changes the game it was given', () => {
    const game = replay('solid', [3])
    drop(game, 3)
    expect(discCount(game)).toBe(1)
    expect(game.turn).toBe('ring')
  })

  it('refuses a position no real game could reach', () => {
    expect(() => replay('solid', [0, 0, 0, 0, 0, 0, 0])).toThrow()
  })
})

describe('winning lines', () => {
  it('wins with four across', () => {
    const game = drop(replay('solid', [0, 0, 1, 1, 2, 2]), 3)
    expect(status(game)).toEqual({ kind: 'won', winner: 'solid' })
    expect([...game.winningCells].sort((a, b) => a - b)).toEqual(
      [0, 1, 2, 3].map((c) => indexOf(c, 0)),
    )
  })

  it('wins with four up a column', () => {
    const game = drop(replay('solid', [0, 1, 0, 1, 0, 1]), 0)
    expect(status(game)).toEqual({ kind: 'won', winner: 'solid' })
    expect([...game.winningCells].sort((a, b) => a - b)).toEqual([0, 1, 2, 3])
  })

  it('wins with four on a rising diagonal', () => {
    const game = drop(replay('solid', [0, 1, 1, 2, 2, 3, 3, 3, 2, 6]), 3)
    expect(status(game)).toEqual({ kind: 'won', winner: 'solid' })
    expect(game.lastMove).toBe(indexOf(3, 3))
    expect([...game.winningCells].sort((a, b) => a - b)).toEqual([
      indexOf(0, 0),
      indexOf(1, 1),
      indexOf(2, 2),
      indexOf(3, 3),
    ])
  })

  it('wins with four on a falling diagonal', () => {
    const game = drop(replay('solid', [6, 5, 5, 4, 4, 3, 3, 3, 4, 0]), 3)
    expect(status(game)).toEqual({ kind: 'won', winner: 'solid' })
    expect([...game.winningCells].sort((a, b) => a - b)).toEqual([
      indexOf(3, 3),
      indexOf(4, 2),
      indexOf(5, 1),
      indexOf(6, 0),
    ])
  })

  it('carries on after three in a row', () => {
    const game = replay('solid', [0, 6, 1, 6, 2])
    expect(status(game)).toEqual({ kind: 'in-progress' })
    expect(game.winningCells).toEqual([])
    expect(game.turn).toBe('ring')
  })

  it('wins with five in a row and highlights all five', () => {
    const game = drop(replay('solid', [0, 0, 1, 1, 3, 3, 4, 4]), 2)
    expect(status(game)).toEqual({ kind: 'won', winner: 'solid' })
    expect([...game.winningCells].sort((a, b) => a - b)).toEqual(
      [0, 1, 2, 3, 4].map((c) => indexOf(c, 0)),
    )
  })

  it('highlights both lines when one disc completes two', () => {
    const game = drop(replay('solid', [3, 4, 4, 2, 6, 5, 6, 5, 6, 4, 5, 4]), 6)
    expect(status(game)).toEqual({ kind: 'won', winner: 'solid' })
    // The bottom four of column 7 and the diagonal rising from column 4,
    // sharing the disc just dropped.
    expect(game.winningCells).toHaveLength(7)
    expect(game.winningCells).toEqual(
      expect.arrayContaining([
        indexOf(6, 0),
        indexOf(6, 1),
        indexOf(6, 2),
        indexOf(6, 3),
        indexOf(3, 0),
        indexOf(4, 1),
        indexOf(5, 2),
      ]),
    )
  })

  it('counts a win with the 42nd disc as a win, not a draw', () => {
    const before = replay('solid', LAST_WIN_41)
    expect(status(before)).toEqual({ kind: 'in-progress' })
    const game = drop(before, 4)
    expect(discCount(game)).toBe(CELL_COUNT)
    expect(status(game)).toEqual({ kind: 'won', winner: 'ring' })
  })

  it('only ever lets the side that just moved win', () => {
    const game = drop(replay('ring', [0, 0, 1, 1, 2, 2]), 3)
    expect(status(game)).toEqual({ kind: 'won', winner: 'ring' })
  })

  it('ignores every drop once the game is over', () => {
    const game = replay('solid', [0, 0, 1, 1, 2, 2, 3])
    expect(drop(game, 5)).toBe(game)
    expect(legalColumns(game)).toEqual([])
  })
})

describe('draws', () => {
  it('is a draw when the board fills with no line', () => {
    const game = drop(replay('solid', DRAW_41), 5)
    expect(discCount(game)).toBe(CELL_COUNT)
    expect(status(game)).toEqual({ kind: 'draw' })
    expect(game.winningCells).toEqual([])
  })

  it('is still in progress with one space left', () => {
    const game = replay('solid', DRAW_41)
    expect(status(game)).toEqual({ kind: 'in-progress' })
    expect(game.turn).toBe('ring')
    expect(legalColumns(game)).toEqual([5])
  })
})

describe('turn order', () => {
  it('lets the starting side move first', () => {
    const game = drop(emptyGame('ring'), 2)
    expect(cellAt(game.cells, 2, 0)).toBe('ring')
  })

  it('strictly alternates turns', () => {
    const game = replay('solid', [0, 0, 1])
    expect(cellAt(game.cells, 0, 0)).toBe('solid')
    expect(cellAt(game.cells, 0, 1)).toBe('ring')
    expect(cellAt(game.cells, 1, 0)).toBe('solid')
    expect(game.turn).toBe('ring')
  })
})
