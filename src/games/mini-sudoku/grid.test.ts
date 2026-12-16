import { describe, expect, it } from 'vitest'
import {
  arePeers,
  coords,
  gridOf,
  makeShape,
  SHAPE,
  specOf,
  step,
} from './grid'

describe('SHAPE', () => {
  it('is six by six', () => {
    expect(SHAPE.size).toBe(6)
    expect(SHAPE.cellCount).toBe(36)
  })

  it('divides the board into six boxes two rows tall and three wide', () => {
    // Read row by row: boxes 0 and 1 across the top two rows, and so on.
    const boxes = Array.from({ length: 6 }, (_, r) =>
      SHAPE.boxOf.slice(r * 6, r * 6 + 6).join(''),
    )
    expect(boxes).toEqual([
      '000111',
      '000111',
      '222333',
      '222333',
      '444555',
      '444555',
    ])
  })

  it('gives every cell 5 row, 5 column and 2 more box peers', () => {
    // 5 in the row, 5 in the column, and the box's 6 cells less the 4
    // already counted (itself, 2 in its row, 1 in its column).
    for (const peers of SHAPE.peers) expect(peers).toHaveLength(12)
  })

  it('lists every row, column and box as a unit of six', () => {
    expect(SHAPE.units).toHaveLength(18)
    for (const unit of SHAPE.units) expect(unit).toHaveLength(6)
  })
})

describe('makeShape', () => {
  it('describes a full-size Sudoku just as well', () => {
    const nine = makeShape(9, 3, 3)
    expect(nine.cellCount).toBe(81)
    expect(nine.peers[0]).toHaveLength(20)
    expect(nine.boxOf[80]).toBe(8)
  })
})

describe('arePeers', () => {
  it('pairs cells sharing a row, a column or a box', () => {
    expect(arePeers(0, 5)).toBe(true) // row
    expect(arePeers(0, 30)).toBe(true) // column
    expect(arePeers(0, 8)).toBe(true) // box (row 2, column 3)
  })

  it('does not pair a cell with itself, or with an unrelated cell', () => {
    expect(arePeers(0, 0)).toBe(false)
    // Row 2, column 4: different row, column and box from the top left.
    expect(arePeers(0, 9)).toBe(false)
  })
})

describe('step', () => {
  it('moves one cell at a time', () => {
    expect(step(0, 'right')).toBe(1)
    expect(step(1, 'right')).toBe(2)
    expect(step(2, 'down')).toBe(8)
    expect(step(8, 'left')).toBe(7)
    expect(step(8, 'up')).toBe(2)
  })

  it('stops at the edges rather than wrapping', () => {
    expect(step(0, 'up')).toBe(0)
    expect(step(0, 'left')).toBe(0)
    expect(step(5, 'right')).toBe(5)
    expect(step(35, 'down')).toBe(35)
    expect(step(35, 'right')).toBe(35)
  })
})

describe('coords', () => {
  it('maps an index to a 1-based row and column', () => {
    expect(coords(0)).toEqual({ row: 1, column: 1 })
    expect(coords(11)).toEqual({ row: 2, column: 6 })
    expect(coords(35)).toEqual({ row: 6, column: 6 })
  })
})

describe('gridOf / specOf', () => {
  it('round-trips the doc shorthand', () => {
    const spec = '62.....1.26.264.3...1..2.4.....5.423'
    const grid = gridOf(spec)
    expect(grid[0]).toBe(6)
    expect(grid[2]).toBeNull()
    expect(specOf(grid)).toBe(spec)
  })
})
