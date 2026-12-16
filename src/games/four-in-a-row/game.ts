/**
 * The rules of Four in a Row: an upright board seven columns wide and six
 * rows tall, where a disc always falls to the lowest empty space of the column
 * it is dropped in, and four or more of one side in a straight line wins.
 *
 * Named `game.ts` rather than `board.ts` for the same reason as Advanced Tic
 * Tac Toe's: the state carries more than the board (whose turn, who started,
 * the winning line), and the board alone answers none of the rule questions.
 */

export const COLUMNS = 7
export const ROWS = 6
export const CELL_COUNT = COLUMNS * ROWS
/** The line length that wins. Longer lines win too. */
export const WIN_LENGTH = 4

/**
 * The two disc styles. Named for their shape, not their colour, because the
 * shape is what tells them apart for a player who can't separate the hues.
 */
export type Side = 'solid' | 'ring'
export type Cell = Side | null

export type Status =
  { kind: 'in-progress' } | { kind: 'won'; winner: Side } | { kind: 'draw' }

/**
 * A game in progress or finished. Every field is derived from the moves
 * played, and `drop` and `emptyGame` are the only ways to make one, so a
 * `Game` can never be internally inconsistent.
 *
 * `cells` is column-major with row 0 at the *bottom*: index `column * ROWS +
 * row`. Gravity then reads naturally — the next disc in a column lands at
 * `heights[column]`.
 */
export interface Game {
  readonly cells: readonly Cell[]
  /** Discs in each column, which is also the row the next one lands in. */
  readonly heights: readonly number[]
  readonly turn: Side
  /** Whoever won the toss. Kept so "Play Again" can restart with them. */
  readonly startingSide: Side
  readonly winner: Side | null
  /** Every cell of every line the winning disc completed; empty otherwise. */
  readonly winningCells: readonly number[]
  /** The cell the last disc landed in, for highlighting it. */
  readonly lastMove: number | null
}

/** The four line directions: across, up, rising diagonal, falling diagonal. */
export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

/**
 * Columns from the centre outwards. The centre column takes part in more
 * lines than any other, so both the computer's tie-breaks and its search
 * ordering prefer it.
 */
export const CENTRE_ORDER: readonly number[] = [3, 2, 4, 1, 5, 0, 6]

export function other(side: Side): Side {
  return side === 'solid' ? 'ring' : 'solid'
}

export function indexOf(column: number, row: number): number {
  return column * ROWS + row
}

export function columnOf(index: number): number {
  return Math.floor(index / ROWS)
}

export function rowOf(index: number): number {
  return index % ROWS
}

/** The cell at (column, row), or `undefined` off the board. */
export function cellAt(
  cells: readonly Cell[],
  column: number,
  row: number,
): Cell | undefined {
  if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS) {
    return undefined
  }
  return cells[indexOf(column, row)]
}

export function emptyGame(startingSide: Side = 'solid'): Game {
  return {
    cells: Array<Cell>(CELL_COUNT).fill(null),
    heights: Array<number>(COLUMNS).fill(0),
    turn: startingSide,
    startingSide,
    winner: null,
    winningCells: [],
    lastMove: null,
  }
}

/**
 * Every run of four or more of `side`'s discs passing through (column, row),
 * one array of cell indices per direction. Only a line through the disc just
 * dropped can be new, so this is all a win check ever needs to look at.
 */
export function linesThrough(
  cells: readonly Cell[],
  column: number,
  row: number,
  side: Side,
): number[][] {
  const found: number[][] = []
  for (const [dc, dr] of DIRECTIONS) {
    const run = [indexOf(column, row)]
    for (const sign of [1, -1]) {
      let k = 1
      while (
        cellAt(cells, column + sign * dc * k, row + sign * dr * k) === side
      ) {
        run.push(indexOf(column + sign * dc * k, row + sign * dr * k))
        k++
      }
    }
    if (run.length >= WIN_LENGTH) found.push(run)
  }
  return found
}

export function discCount(game: Game): number {
  return game.heights.reduce((sum, h) => sum + h, 0)
}

export function isFull(game: Game): boolean {
  return discCount(game) === CELL_COUNT
}

export function status(game: Game): Status {
  // A win is checked before fullness, so the 42nd disc completing a line is
  // a win rather than a draw.
  if (game.winner) return { kind: 'won', winner: game.winner }
  if (isFull(game)) return { kind: 'draw' }
  return { kind: 'in-progress' }
}

export function isOver(game: Game): boolean {
  return status(game).kind !== 'in-progress'
}

/** Columns that still take a disc, left to right; none once the game is over. */
export function legalColumns(game: Game): number[] {
  if (isOver(game)) return []
  const out: number[] = []
  for (let c = 0; c < COLUMNS; c++) if (game.heights[c] < ROWS) out.push(c)
  return out
}

/**
 * Drops the side to move into `column`. Returns the *same* game reference if
 * the drop is illegal — the column is full or off the board, or the game is
 * already over — so callers can detect a no-op, and the turn does not pass.
 */
export function drop(game: Game, column: number): Game {
  if (isOver(game)) return game
  if (!Number.isInteger(column) || column < 0 || column >= COLUMNS) return game
  const row = game.heights[column]
  if (row >= ROWS) return game

  const side = game.turn
  const index = indexOf(column, row)
  const cells = [...game.cells]
  cells[index] = side
  const heights = [...game.heights]
  heights[column] = row + 1

  const runs = linesThrough(cells, column, row, side)
  return {
    ...game,
    cells,
    heights,
    turn: other(side),
    winner: runs.length > 0 ? side : null,
    // A single disc can complete two lines at once; both are highlighted.
    winningCells: [...new Set(runs.flat())],
    lastMove: index,
  }
}

/**
 * Plays `columns` in order from an empty board. Throws on an illegal drop, so a
 * test position can only be one a real game could reach.
 */
export function replay(startingSide: Side, columns: readonly number[]): Game {
  let game = emptyGame(startingSide)
  for (const column of columns) {
    const next = drop(game, column)
    if (next === game) throw new Error(`Illegal drop in column ${column}`)
    game = next
  }
  return game
}
