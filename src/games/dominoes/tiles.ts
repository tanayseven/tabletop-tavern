import { isDouble, type Laid, type Tile } from './game'

/**
 * How tiles are named and drawn: the words a screen reader hears, the pip
 * patterns, and where each tile on the table sits in the snake. Kept out of
 * the component so the arithmetic is tested without rendering.
 */

const NUMBERS = ['blank', 'one', 'two', 'three', 'four', 'five', 'six']

/** "six and four", "double three". */
export function speak(tile: Tile): string {
  return isDouble(tile)
    ? `double ${NUMBERS[tile[0]]}`
    : `${NUMBERS[tile[0]]} and ${NUMBERS[tile[1]]}`
}

export function numberName(n: number): string {
  return NUMBERS[n]
}

/** "6–4", for the status and action lines. */
export function show(tile: Tile): string {
  return `${tile[0]}–${tile[1]}`
}

/**
 * Which cells of a half's 3x3 grid hold a pip, read row by row. `turned` is
 * for a half lying on its side, where the six runs in rows rather than
 * columns, as it does on a real tile laid flat.
 */
export function pipCells(n: number, turned = false): readonly number[] {
  switch (n) {
    case 1:
      return [4]
    case 2:
      return [2, 6]
    case 3:
      return [2, 4, 6]
    case 4:
      return [0, 2, 6, 8]
    case 5:
      return [0, 2, 4, 6, 8]
    case 6:
      return turned ? [0, 1, 2, 6, 7, 8] : [0, 2, 3, 5, 6, 8]
    default:
      return []
  }
}

// --- The table --------------------------------------------------------------

/** The table is a fixed snake of 7 x 4 slots: room for the whole set. */
export const TABLE_COLUMNS = 7
export const TABLE_ROWS = 4
export const TABLE_SLOTS = TABLE_COLUMNS * TABLE_ROWS

/**
 * The slot the lead is set down in. The line grows from both ends, so the lead
 * sits at the bend between the second and third rows: 13 slots behind it for
 * the left end, 14 ahead for the right, and a typical round never has to move
 * a tile once it is down.
 */
export const LEAD_SLOT = 13

export interface Placed {
  readonly laid: Laid
  /** 1-based, for `grid-row` and `grid-column`. */
  readonly row: number
  readonly column: number
  /** True on rows running right to left, where the tile is drawn mirrored. */
  readonly reversed: boolean
}

/**
 * Where each tile of the line sits. The snake runs left to right on the first
 * row, right to left on the second, and so on. The lead stays at `LEAD_SLOT`
 * unless one end has run out of room, and only then does the line shift along.
 *
 * `leadIndex` is where the lead now is in the line: the number of tiles laid
 * on its left.
 */
export function layout(line: readonly Laid[], leadIndex: number): Placed[] {
  const start = Math.min(
    Math.max(LEAD_SLOT - leadIndex, 0),
    TABLE_SLOTS - line.length,
  )
  return line.map((laid, i) => {
    const slot = start + i
    const row = Math.floor(slot / TABLE_COLUMNS)
    const along = slot % TABLE_COLUMNS
    const reversed = row % 2 === 1
    return {
      laid,
      row: row + 1,
      column: (reversed ? TABLE_COLUMNS - 1 - along : along) + 1,
      reversed,
    }
  })
}
