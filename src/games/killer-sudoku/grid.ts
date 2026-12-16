/**
 * The 9x9 grid and its cages -- the geometry everything else in Killer Sudoku
 * stands on. No rules about entries here (that is `game.ts`) and no solving
 * (that is `solver.ts`).
 *
 * Cells are numbered across each row from the top left, 0 to 80.
 */

export type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
export type Value = Digit | null
export type Grid = readonly Value[]

export const SIZE = 9
export const BOX = 3
export const CELLS = SIZE * SIZE
export const DIGITS: readonly Digit[] = [1, 2, 3, 4, 5, 6, 7, 8, 9]

/** What every row, column and box adds up to. */
export const UNIT_SUM = 45

export const INDICES: readonly number[] = Array.from(
  { length: CELLS },
  (_, i) => i,
)

export function rowOf(cell: number): number {
  return Math.floor(cell / SIZE)
}

export function columnOf(cell: number): number {
  return cell % SIZE
}

export function boxOf(cell: number): number {
  return Math.floor(rowOf(cell) / BOX) * BOX + Math.floor(columnOf(cell) / BOX)
}

/** True when two different cells share a row, column or box. */
export function sees(a: number, b: number): boolean {
  return (
    a !== b &&
    (rowOf(a) === rowOf(b) ||
      columnOf(a) === columnOf(b) ||
      boxOf(a) === boxOf(b))
  )
}

/** For each cell, the 20 others in its row, column or box. */
export const PEERS: readonly (readonly number[])[] = INDICES.map((i) =>
  INDICES.filter((j) => sees(i, j)),
)

/** The 27 groups that must each hold every digit once: rows, columns, boxes. */
export const UNITS: readonly (readonly number[])[] = [
  ...Array.from({ length: SIZE }, (_, r) =>
    INDICES.filter((i) => rowOf(i) === r),
  ),
  ...Array.from({ length: SIZE }, (_, c) =>
    INDICES.filter((i) => columnOf(i) === c),
  ),
  ...Array.from({ length: SIZE }, (_, b) =>
    INDICES.filter((i) => boxOf(i) === b),
  ),
]

/** For each cell, the cells directly above, below, left and right of it. */
export const NEIGHBOURS: readonly (readonly number[])[] = INDICES.map((i) => {
  const out: number[] = []
  if (rowOf(i) > 0) out.push(i - SIZE)
  if (rowOf(i) < SIZE - 1) out.push(i + SIZE)
  if (columnOf(i) > 0) out.push(i - 1)
  if (columnOf(i) < SIZE - 1) out.push(i + 1)
  return out
})

// --- Cages -----------------------------------------------------------------

/**
 * A group of cells joined edge to edge, whose digits add up to `total` and
 * never repeat. `cells` is kept in ascending order, so `cells[0]` is always
 * the cage's first cell -- the leftmost cell of its top row, where the total
 * is drawn.
 */
export interface Cage {
  readonly cells: readonly number[]
  readonly total: number
}

export type Cages = readonly Cage[]

/** For each cell, the index of the cage it belongs to. */
export function cageIndex(cages: Cages): readonly number[] {
  const out = Array<number>(CELLS).fill(-1)
  cages.forEach((cage, k) => cage.cells.forEach((i) => (out[i] = k)))
  return out
}

/**
 * Splits a set of cells into the pieces that are joined edge to edge, each
 * piece in ascending order.
 */
export function pieces(cells: readonly number[]): number[][] {
  const left = new Set(cells)
  const out: number[][] = []
  for (const first of cells) {
    if (!left.has(first)) continue
    left.delete(first)
    const piece = [first]
    for (let p = 0; p < piece.length; p++) {
      for (const j of NEIGHBOURS[piece[p]]) {
        if (left.has(j)) {
          left.delete(j)
          piece.push(j)
        }
      }
    }
    out.push(piece.sort((a, b) => a - b))
  }
  return out
}

/** True when the cells form one piece, joined edge to edge. */
export function isJoined(cells: readonly number[]): boolean {
  return cells.length > 0 && pieces(cells).length === 1
}

/** Cages over `groups` of cells, each totalled from `solution`, in board order. */
export function withTotals(
  groups: readonly (readonly number[])[],
  solution: Grid,
): Cage[] {
  return groups
    .map((cells) => {
      const sorted = [...cells].sort((a, b) => a - b)
      return {
        cells: sorted,
        total: sorted.reduce((sum, i) => sum + (solution[i] ?? 0), 0),
      }
    })
    .sort((a, b) => a.cells[0] - b.cells[0])
}

/** The sides of `cell` that face a different cage (or the board's edge). */
export interface Sides {
  top: boolean
  bottom: boolean
  left: boolean
  right: boolean
}

export function cageSides(cageOf: readonly number[], cell: number): Sides {
  const r = rowOf(cell)
  const c = columnOf(cell)
  const other = (j: number) => cageOf[j] !== cageOf[cell]
  return {
    top: r === 0 || other(cell - SIZE),
    bottom: r === SIZE - 1 || other(cell + SIZE),
    left: c === 0 || other(cell - 1),
    right: c === SIZE - 1 || other(cell + 1),
  }
}

// --- Text shorthand --------------------------------------------------------

/** `'.'` for an empty cell, digits otherwise -- the shorthand the tests use. */
export function parseGrid(spec: string): Grid {
  if (spec.length !== CELLS) {
    throw new Error(`A grid needs ${CELLS} cells, got ${spec.length}`)
  }
  return [...spec].map((ch) => (ch === '.' ? null : (Number(ch) as Digit)))
}

export function formatGrid(grid: Grid): string {
  return grid.map((v) => (v === null ? '.' : String(v))).join('')
}

/**
 * Cages written as 81 characters, one per cell; cells sharing a character
 * share a cage. The totals are worked out from `solution`. This is how the
 * design doc writes its reference puzzle.
 */
export function parseCages(layout: string, solution: Grid): Cage[] {
  if (layout.length !== CELLS) {
    throw new Error(`A layout needs ${CELLS} cells, got ${layout.length}`)
  }
  const groups = new Map<string, number[]>()
  ;[...layout].forEach((ch, i) => {
    const group = groups.get(ch)
    if (group) group.push(i)
    else groups.set(ch, [i])
  })
  return withTotals([...groups.values()], solution)
}
