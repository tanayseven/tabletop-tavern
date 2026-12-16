import { pick, type Rng } from '../shared/difficulty'

/**
 * The rules of Merge Tiles: a 4x4 board of numbered tiles that all slide one
 * way at once, equal tiles merging into their sum, and one new small tile after
 * every move that changed anything.
 *
 * Everything here is pure and immutable. The only randomness -- where a new
 * tile lands and whether it is a 2 or a 4 -- comes from an injected `Rng`, so
 * a test can replay exactly the same game.
 */

export const SIZE = 4
export const CELLS = SIZE * SIZE

/** The tile that wins the game the first time it appears. */
export const TARGET = 2048

/** How often a new tile is a 4 rather than a 2. */
export const FOUR_CHANCE = 0.1

/** A tile's value, or `null` for an empty cell. */
export type Cell = number | null

export type Direction = 'up' | 'down' | 'left' | 'right'

export const DIRECTIONS: readonly Direction[] = ['up', 'left', 'down', 'right']

/**
 * - `playing`: moves are accepted.
 * - `won`: the first 2048 has just appeared; moves wait for Keep Going.
 * - `over`: no move is possible. `won` on the game says whether it was a win
 *   as well.
 */
export type Phase = 'playing' | 'won' | 'over'

/** What the last move did, for the status line. */
export interface MoveReport {
  readonly direction: Direction
  readonly merges: number
  readonly gained: number
  readonly spawned: { readonly index: number; readonly value: number } | null
  /** Whether this move made the game's first 2048. */
  readonly firstWin: boolean
}

export interface Game {
  /** Row-major, `SIZE * SIZE` long. */
  readonly cells: readonly Cell[]
  readonly score: number
  readonly moves: number
  readonly phase: Phase
  /** Set by the first 2048 and never cleared, so a later one isn't a win. */
  readonly won: boolean
  /** The tile that appeared after the last move: the dashed ring. */
  readonly spawned: number | null
  /** Tiles made by a merge on the last move: the solid ring. */
  readonly merged: readonly number[]
  /** `null` for a fresh game, before anything has moved. */
  readonly last: MoveReport | null
}

export function rowOf(index: number): number {
  return Math.floor(index / SIZE)
}

export function columnOf(index: number): number {
  return index % SIZE
}

// --- Sliding --------------------------------------------------------------

export interface LineResult {
  readonly line: readonly Cell[]
  /** For each output position, whether a merge made that tile. */
  readonly merged: readonly boolean[]
  readonly gained: number
}

/**
 * Slides one line towards its index 0. Merging starts at that end and each
 * tile merges at most once, so 2,2,2 becomes 4,2 and 4,4,8 becomes 8,8.
 */
export function slideLine(line: readonly Cell[]): LineResult {
  const tiles = line.filter((cell): cell is number => cell !== null)
  const out: Cell[] = []
  const merged: boolean[] = []
  let gained = 0

  for (let i = 0; i < tiles.length; i++) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      const value = tiles[i] * 2
      out.push(value)
      merged.push(true)
      gained += value
      i++ // the partner is used up
    } else {
      out.push(tiles[i])
      merged.push(false)
    }
  }
  while (out.length < line.length) {
    out.push(null)
    merged.push(false)
  }
  return { line: out, merged, gained }
}

/**
 * The board indices of each line, listed from the edge being slid towards, so
 * every direction reduces to `slideLine` on four lines.
 */
export function linesFor(direction: Direction): number[][] {
  const lines: number[][] = []
  for (let a = 0; a < SIZE; a++) {
    const line: number[] = []
    for (let b = 0; b < SIZE; b++) {
      switch (direction) {
        case 'left':
          line.push(a * SIZE + b)
          break
        case 'right':
          line.push(a * SIZE + (SIZE - 1 - b))
          break
        case 'up':
          line.push(b * SIZE + a)
          break
        case 'down':
          line.push((SIZE - 1 - b) * SIZE + a)
          break
      }
    }
    lines.push(line)
  }
  return lines
}

export interface SlideResult {
  readonly cells: readonly Cell[]
  /** Board indices of tiles made by a merge. */
  readonly merged: readonly number[]
  readonly gained: number
  readonly changed: boolean
}

/** Every tile slid `direction`, before any new tile. */
export function slide(
  cells: readonly Cell[],
  direction: Direction,
): SlideResult {
  const next = [...cells]
  const merged: number[] = []
  let gained = 0
  let changed = false

  for (const indices of linesFor(direction)) {
    const result = slideLine(indices.map((i) => cells[i]))
    indices.forEach((boardIndex, k) => {
      if (result.line[k] !== cells[boardIndex]) changed = true
      next[boardIndex] = result.line[k]
      if (result.merged[k]) merged.push(boardIndex)
    })
    gained += result.gained
  }
  merged.sort((a, b) => a - b)
  return { cells: next, merged, gained, changed }
}

/** A move is possible if any cell is empty or any two neighbours match. */
export function canMove(cells: readonly Cell[]): boolean {
  for (let i = 0; i < CELLS; i++) {
    const value = cells[i]
    if (value === null) return true
    if (columnOf(i) < SIZE - 1 && cells[i + 1] === value) return true
    if (rowOf(i) < SIZE - 1 && cells[i + SIZE] === value) return true
  }
  return false
}

// --- New tiles ------------------------------------------------------------

export function emptyCells(cells: readonly Cell[]): number[] {
  const empty: number[] = []
  cells.forEach((cell, index) => {
    if (cell === null) empty.push(index)
  })
  return empty
}

/**
 * One new tile on a uniformly chosen empty cell: a 2 nine times in ten, a 4
 * otherwise. The cell is drawn first, then the value. Returns `null` on a full
 * board, which a real move never leaves.
 */
export function spawn(
  cells: readonly Cell[],
  rng: Rng,
): { cells: readonly Cell[]; index: number; value: number } | null {
  const empty = emptyCells(cells)
  if (empty.length === 0) return null
  const index = pick(empty, rng)
  const value = rng() < FOUR_CHANCE ? 4 : 2
  const next = [...cells]
  next[index] = value
  return { cells: next, index, value }
}

// --- Games ----------------------------------------------------------------

/** A fresh game: two tiles in two different random cells. */
export function newGame(rng: Rng): Game {
  let cells: readonly Cell[] = Array<Cell>(CELLS).fill(null)
  for (let i = 0; i < 2; i++) cells = spawn(cells, rng)?.cells ?? cells
  return {
    cells,
    score: 0,
    moves: 0,
    phase: 'playing',
    won: false,
    spawned: null,
    merged: [],
    last: null,
  }
}

/**
 * A game in any position, for tests and rigged starts. The phase is worked out
 * from the cells, so a fixture can't claim a phase its board contradicts.
 */
export function gameOf(
  cells: readonly Cell[],
  options: { score?: number; moves?: number; won?: boolean } = {},
): Game {
  if (cells.length !== CELLS) {
    throw new Error(`A board has ${CELLS} cells, not ${cells.length}`)
  }
  return {
    cells: [...cells],
    score: options.score ?? 0,
    moves: options.moves ?? 0,
    phase: canMove(cells) ? 'playing' : 'over',
    won: options.won ?? false,
    spawned: null,
    merged: [],
    last: null,
  }
}

/**
 * The game after sliding `direction`. Returns the *same* game reference when
 * the move is ignored -- nothing would change, or the game is paused on a win
 * or over -- so a caller can tell an ignored move from a real one.
 */
export function move(game: Game, direction: Direction, rng: Rng): Game {
  if (game.phase !== 'playing') return game
  const slid = slide(game.cells, direction)
  if (!slid.changed) return game

  // A changed board always has a gap: a tile slid or two merged.
  const landed = spawn(slid.cells, rng)
  const cells = landed?.cells ?? slid.cells

  const firstWin =
    !game.won && slid.merged.some((index) => slid.cells[index] === TARGET)
  const stuck = !canMove(cells)

  return {
    cells,
    score: game.score + slid.gained,
    moves: game.moves + 1,
    phase: stuck ? 'over' : firstWin ? 'won' : 'playing',
    won: game.won || firstWin,
    spawned: landed?.index ?? null,
    merged: slid.merged,
    last: {
      direction,
      merges: slid.merged.length,
      gained: slid.gained,
      spawned: landed ? { index: landed.index, value: landed.value } : null,
      firstWin,
    },
  }
}

/** Keep Going: the same board, score and moves, with play resumed. */
export function keepGoing(game: Game): Game {
  if (game.phase !== 'won') return game
  return { ...game, phase: 'playing' }
}

/** Whether a move could ever be accepted again without a new game. */
export function isOver(game: Game): boolean {
  return game.phase === 'over'
}

// --- Words ----------------------------------------------------------------

export function where(index: number): string {
  return `row ${rowOf(index) + 1}, column ${columnOf(index) + 1}`
}

/** What the status line says about the game as it stands. */
export function report(game: Game): string {
  if (game.phase === 'over') {
    return game.last?.firstWin
      ? `You made ${TARGET} — and no moves are left. Final score ${game.score}.`
      : `No moves left. Final score ${game.score}.`
  }
  if (game.phase === 'won') {
    return `You made ${TARGET}! Keep going, or start again. Score ${game.score}.`
  }
  const last = game.last
  if (last === null) {
    return 'New game. Slide the tiles with the arrow keys, a swipe or the buttons below.'
  }
  let text = `Slid ${last.direction}.`
  if (last.merges > 0) {
    text += ` ${last.merges} merge${last.merges > 1 ? 's' : ''}, +${last.gained}.`
  }
  if (last.spawned) {
    text += ` New ${last.spawned.value} at ${where(last.spawned.index)}.`
  }
  return text
}

/** The status line for a move that changed nothing. */
export function blockedReport(direction: Direction): string {
  return `Nothing can slide ${direction}. No new tile.`
}

// --- Input ----------------------------------------------------------------

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
}

/** The direction a key slides, if any. W, A, S and D in either case. */
export function keyDirection(key: string): Direction | null {
  return KEYS[key] ?? KEYS[key.toLowerCase()] ?? null
}

/**
 * The direction of a swipe that travelled (dx, dy), read by whichever axis
 * moved further. Anything shorter than `minimum` is a tap, not a swipe.
 */
export function swipeDirection(
  dx: number,
  dy: number,
  minimum: number,
): Direction | null {
  const travel = Math.max(Math.abs(dx), Math.abs(dy))
  if (travel === 0 || travel < minimum) return null
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

/**
 * How far a tile's shade leans from the board colour towards the grid colour,
 * as a percentage. It deepens with the value, and skips the middle of the
 * range, where neither the light nor the dark ink would read well on it.
 */
export function shadeOf(value: number): number {
  const level = Math.log2(value) // 1 for a 2, 11 for 2048
  if (level <= 5) return 8 + level * 6 // 2..32: light tiles, 14%..38%
  return Math.min(100, 56 + (level - 5) * 6) // 64 on: dark tiles, 62%..100%
}

/** Whether a tile of this shade carries the light ink rather than the dark. */
export function isDeep(value: number): boolean {
  return shadeOf(value) > 50
}
