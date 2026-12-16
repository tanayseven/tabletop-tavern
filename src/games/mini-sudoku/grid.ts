/**
 * The geometry of a Sudoku-style grid: which cells share a row, a column or a
 * box.
 *
 * Written for any square grid of rectangular boxes rather than for 6x6 alone,
 * because the design doc promises that Sudoku is "the same game on a bigger
 * board". Nothing here knows the board is six wide; `SHAPE` below is the one
 * place that says so.
 */

/** A digit from 1 to the grid's size, or `null` for an empty cell. */
export type Cell = number | null

export type Grid = readonly Cell[]

export interface Shape {
  /** Cells along one side, and the highest digit. */
  readonly size: number
  readonly boxRows: number
  readonly boxCols: number
  readonly cellCount: number
  /** 0-based row, column and box of each cell, indexed by cell. */
  readonly rowOf: readonly number[]
  readonly colOf: readonly number[]
  readonly boxOf: readonly number[]
  /** Every other cell sharing a row, column or box with each cell. */
  readonly peers: readonly (readonly number[])[]
  /** Every row, then every column, then every box, as lists of cells. */
  readonly units: readonly (readonly number[])[]
}

/**
 * Builds the geometry for a `size`-by-`size` grid of `boxRows`-by-`boxCols`
 * boxes. Cells are numbered across each row from the top left, and boxes the
 * same way.
 */
export function makeShape(
  size: number,
  boxRows: number,
  boxCols: number,
): Shape {
  const cells = [...Array(size * size).keys()]
  const rowOf = cells.map((i) => Math.floor(i / size))
  const colOf = cells.map((i) => i % size)
  const boxesPerRow = size / boxCols
  const boxOf = cells.map(
    (i) =>
      Math.floor(rowOf[i] / boxRows) * boxesPerRow +
      Math.floor(colOf[i] / boxCols),
  )
  const peers = cells.map((i) =>
    cells.filter(
      (j) =>
        j !== i &&
        (rowOf[j] === rowOf[i] ||
          colOf[j] === colOf[i] ||
          boxOf[j] === boxOf[i]),
    ),
  )
  const units: number[][] = []
  for (const of of [rowOf, colOf, boxOf]) {
    for (let u = 0; u < size; u++) units.push(cells.filter((i) => of[i] === u))
  }
  return {
    size,
    boxRows,
    boxCols,
    cellCount: size * size,
    rowOf,
    colOf,
    boxOf,
    peers,
    units,
  }
}

/** Mini Sudoku's board: six by six, in boxes two rows tall and three wide. */
export const SHAPE: Shape = makeShape(6, 2, 3)

/**
 * A grid from a string with one character per cell, `.` for empty -- the same
 * shorthand the design doc's test cases use, so a fixture can be read off the
 * page.
 */
export function gridOf(spec: string): Cell[] {
  return [...spec].map((c) => (c === '.' ? null : Number(c)))
}

/** The reverse of `gridOf`, for readable test failures. */
export function specOf(grid: Grid): string {
  return grid.map((c) => (c === null ? '.' : String(c))).join('')
}

/** 1-based row/column of a cell, for aria labels and status text. */
export function coords(
  index: number,
  shape: Shape = SHAPE,
): { row: number; column: number } {
  return { row: shape.rowOf[index] + 1, column: shape.colOf[index] + 1 }
}

/** True when `a` and `b` are different cells sharing a row, column or box. */
export function arePeers(a: number, b: number, shape: Shape = SHAPE): boolean {
  return shape.peers[a].includes(b)
}

export type Direction = 'up' | 'down' | 'left' | 'right'

/**
 * The cell one step from `index` in `direction`, staying put at the edge
 * rather than wrapping -- wrapping would jump the selection across the board
 * and lose the player's place.
 */
export function step(
  index: number,
  direction: Direction,
  shape: Shape = SHAPE,
): number {
  const last = shape.size - 1
  let row = shape.rowOf[index]
  let col = shape.colOf[index]
  if (direction === 'up') row = Math.max(0, row - 1)
  if (direction === 'down') row = Math.min(last, row + 1)
  if (direction === 'left') col = Math.max(0, col - 1)
  if (direction === 'right') col = Math.min(last, col + 1)
  return row * shape.size + col
}
