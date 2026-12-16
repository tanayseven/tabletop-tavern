/**
 * Freestyle Gomoku: two players take turns placing stones on a 15x15 board,
 * and the first to make an unbroken line of five *or more* wins. Black always
 * moves first; stones never move and are never removed.
 *
 * Points are indexed row-major from the top-left, `row * SIZE + column`. The
 * names players see are the other way up -- columns lettered A to O from the
 * left, rows numbered 1 to 15 from the *bottom* -- so the centre is H8 and the
 * top-left point is A15.
 */

export type Stone = 'black' | 'white'
export type Cell = Stone | null

export type Status =
  | { kind: 'in-progress' }
  /** `line` holds every stone of every completed line, sorted by index. */
  | { kind: 'won'; winner: Stone; line: readonly number[] }
  | { kind: 'draw' }

export const SIZE = 15
export const POINT_COUNT = SIZE * SIZE
/** H8. */
export const CENTRE = 7 * SIZE + 7

const LETTERS = 'ABCDEFGHIJKLMNO'

/** Across, down, the falling diagonal and the rising diagonal. */
export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]

/** The length that wins. Freestyle: anything this long or longer. */
export const WIN_LENGTH = 5

export interface Game {
  readonly cells: readonly Cell[]
  /** Whose move it is; after a win, the winner (nobody moves again). */
  readonly turn: Stone
  readonly lastMove: number | null
  /** Stones on the board, so a draw is a count rather than a scan. */
  readonly placed: number
  readonly status: Status
}

export function other(stone: Stone): Stone {
  return stone === 'black' ? 'white' : 'black'
}

export function rowOf(index: number): number {
  return Math.floor(index / SIZE)
}

export function columnOf(index: number): number {
  return index % SIZE
}

export function inside(row: number, column: number): boolean {
  return row >= 0 && row < SIZE && column >= 0 && column < SIZE
}

/** "H8" for the centre: a letter for the column, rows counted from the bottom. */
export function pointName(index: number): string {
  return `${LETTERS[columnOf(index)]}${SIZE - rowOf(index)}`
}

/** The inverse of `pointName`; throws on anything that isn't a point. */
export function parsePoint(name: string): number {
  const column = LETTERS.indexOf(name[0]?.toUpperCase() ?? '')
  const row = SIZE - Number(name.slice(1))
  if (column < 0 || !Number.isInteger(row) || !inside(row, column)) {
    throw new Error(`not a point: ${name}`)
  }
  return row * SIZE + column
}

/** The centre and the four points halfway to each corner -- guide marks only. */
export const GUIDE_POINTS: readonly number[] = [
  'D4',
  'L4',
  'D12',
  'L12',
  'H8',
].map(parsePoint)

export function emptyGame(): Game {
  return {
    cells: Array<Cell>(POINT_COUNT).fill(null),
    turn: 'black',
    lastMove: null,
    placed: 0,
    status: { kind: 'in-progress' },
  }
}

/**
 * Every stone in a line of five or more through `index`, in any direction,
 * including `index` itself. Empty when the stone there completes nothing.
 *
 * Walks rows and columns rather than stepping through flat indices, which is
 * what keeps a row from "wrapping" off the right-hand edge onto the next row.
 */
export function linesThrough(cells: readonly Cell[], index: number): number[] {
  const stone = cells[index]
  if (!stone) return []
  const row = rowOf(index)
  const column = columnOf(index)
  const found = new Set<number>()
  for (const [dr, dc] of DIRECTIONS) {
    const run = [index]
    for (const sign of [1, -1]) {
      let r = row + dr * sign
      let c = column + dc * sign
      while (inside(r, c) && cells[r * SIZE + c] === stone) {
        run.push(r * SIZE + c)
        r += dr * sign
        c += dc * sign
      }
    }
    if (run.length >= WIN_LENGTH) for (const i of run) found.add(i)
  }
  return [...found].sort((a, b) => a - b)
}

/** Would `stone` at the empty point `index` make five or more? */
export function wouldWin(
  cells: readonly Cell[],
  index: number,
  stone: Stone,
): boolean {
  if (cells[index] !== null) return false
  const trial = [...cells]
  trial[index] = stone
  return linesThrough(trial, index).length > 0
}

export function emptyPoints(cells: readonly Cell[]): number[] {
  const out: number[] = []
  cells.forEach((cell, i) => {
    if (cell === null) out.push(i)
  })
  return out
}

/**
 * The game after the side to move places a stone on `index`. Returns the
 * *same* game if the move is illegal -- the point is taken, off the board, or
 * the game is already over -- so callers can detect a no-op without
 * duplicating the guards.
 */
export function play(game: Game, index: number): Game {
  if (game.status.kind !== 'in-progress') return game
  if (!Number.isInteger(index) || index < 0 || index >= POINT_COUNT) {
    return game
  }
  if (game.cells[index] !== null) return game

  const cells = [...game.cells]
  cells[index] = game.turn
  const placed = game.placed + 1
  const line = linesThrough(cells, index)

  // Only the side that just moved can have made a line, and a line is checked
  // before fullness, so a five on the very last point is a win, not a draw.
  let status: Status = { kind: 'in-progress' }
  if (line.length > 0) status = { kind: 'won', winner: game.turn, line }
  else if (placed === POINT_COUNT) status = { kind: 'draw' }

  return {
    cells,
    turn: status.kind === 'in-progress' ? other(game.turn) : game.turn,
    lastMove: index,
    placed,
    status,
  }
}

/**
 * Plays a list of point names from an empty board, Black first -- the move
 * lists the design doc's test cases are written in. Throws on an illegal move
 * so a broken fixture fails loudly instead of quietly skipping a stone.
 */
export function fromMoves(moves: readonly string[] | string): Game {
  const list =
    typeof moves === 'string' ? moves.split(/\s+/).filter(Boolean) : moves
  let game = emptyGame()
  for (const name of list) {
    const next = play(game, parsePoint(name))
    if (next === game) throw new Error(`illegal move ${name}`)
    game = next
  }
  return game
}
