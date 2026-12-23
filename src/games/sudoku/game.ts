import {
  CELLS,
  columnOf,
  PEERS,
  rowOf,
  sees,
  SIZE,
  type Digit,
  type Grid,
  type Puzzle,
  type PuzzleDifficulty,
  type Value,
} from './puzzle'

/**
 * A puzzle in play: the givens it started with and the player's own entries
 * over the top. The two are kept apart so a given can never be overwritten,
 * and so the screen can tell them apart.
 *
 * Deliberately no copy of the solution here. Entries are never checked against
 * the answer -- the game only reports what the player could see for
 * themselves -- and keeping the answer out of the state makes that a property
 * of the types rather than a promise.
 */
export interface Game {
  readonly givens: Grid
  /** Always `null` where a given sits. */
  readonly entries: Grid
  readonly difficulty: PuzzleDifficulty
}

export function newGame(puzzle: Puzzle): Game {
  return {
    givens: puzzle.givens,
    entries: Array<Value>(CELLS).fill(null),
    difficulty: puzzle.difficulty,
  }
}

/** Builds a game straight from grids -- for fixed positions and tests. */
export function gameOf(
  givens: Grid,
  entries: Grid = Array<Value>(CELLS).fill(null),
  difficulty: PuzzleDifficulty = 'easy',
): Game {
  return {
    givens,
    entries: entries.map((v, i) => (givens[i] === null ? v : null)),
    difficulty,
  }
}

export function isGiven(game: Game, cell: number): boolean {
  return game.givens[cell] !== null
}

/** What the board shows in each cell, givens and entries together. */
export function values(game: Game): Grid {
  return game.givens.map((g, i) => g ?? game.entries[i])
}

export function valueAt(game: Game, cell: number): Value {
  return game.givens[cell] ?? game.entries[cell]
}

/**
 * Every cell whose digit also appears elsewhere in its row, column or box --
 * givens included, so the player can see what their entry collides with.
 */
export function clashes(game: Game): ReadonlySet<number> {
  const grid = values(game)
  const out = new Set<number>()
  for (let i = 0; i < CELLS; i++) {
    const v = grid[i]
    if (v !== null && PEERS[i].some((j) => grid[j] === v)) out.add(i)
  }
  return out
}

export function cellsLeft(game: Game): number {
  return values(game).filter((v) => v === null).length
}

/**
 * Solved the moment every cell is filled and nothing clashes. With exactly one
 * solution, that grid *is* the solution, so there is nothing to compare with.
 */
export function isSolved(game: Game): boolean {
  return cellsLeft(game) === 0 && clashes(game).size === 0
}

/**
 * Places `digit` in `cell`, replacing any entry there. Returns the *same*
 * game when nothing may change -- the cell is a given, or the puzzle is
 * already solved -- so callers can spot a no-op the way Tic Tac Toe's `place`
 * lets them. A clashing digit is allowed; the game points it out instead.
 */
export function enter(game: Game, cell: number, digit: Digit): Game {
  if (isGiven(game, cell) || isSolved(game)) return game
  if (game.entries[cell] === digit) return game
  const entries = [...game.entries]
  entries[cell] = digit
  return { ...game, entries }
}

/** Empties `cell` if it holds an entry. Givens, and a solved board, are left alone. */
export function erase(game: Game, cell: number): Game {
  if (isGiven(game, cell) || isSolved(game)) return game
  if (game.entries[cell] === null) return game
  const entries = [...game.entries]
  entries[cell] = null
  return { ...game, entries }
}

/**
 * The digit a key stands for, or `null` for every other key. Only 1 to 9 do
 * anything -- 0 is not a Sudoku digit.
 */
export function digitForKey(key: string): Digit | null {
  return /^[1-9]$/.test(key) ? (Number(key) as Digit) : null
}

export type Direction = 'up' | 'down' | 'left' | 'right'

const STEPS: Record<Direction, [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
}

/** The cell one step from `cell`, stopping at the board's edges. */
export function move(cell: number, direction: Direction): number {
  const [dr, dc] = STEPS[direction]
  const r = Math.min(SIZE - 1, Math.max(0, rowOf(cell) + dr))
  const c = Math.min(SIZE - 1, Math.max(0, columnOf(cell) + dc))
  return r * SIZE + c
}

export function directionForKey(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
      return 'up'
    case 'ArrowDown':
      return 'down'
    case 'ArrowLeft':
      return 'left'
    case 'ArrowRight':
      return 'right'
    default:
      return null
  }
}

export type Highlight = 'selected' | 'same' | 'peer' | null

/**
 * How `cell` is lit given the selection: the selected cell itself, another
 * cell holding the same digit, or a faint tint for sharing its row, column or
 * box. Same-digit outranks the tint, since that is what the player is hunting
 * for. An empty selection lights no digits.
 */
export function highlight(
  game: Game,
  selected: number | null,
  cell: number,
): Highlight {
  if (selected === null) return null
  if (cell === selected) return 'selected'
  const digit = valueAt(game, selected)
  if (digit !== null && valueAt(game, cell) === digit) return 'same'
  if (sees(cell, selected)) return 'peer'
  return null
}

/**
 * The status line in two halves: the count, which a screen may draw as a tile
 * instead, and what is worth saying besides. They join up as `statusText`.
 */
export function statusParts(game: Game): { count: string; note: string } {
  if (isSolved(game)) return { count: '', note: 'Solved!' }
  const left = cellsLeft(game)
  // A full grid that clashes says so, rather than counting zero cells left.
  if (left === 0) {
    return { count: '', note: 'The grid is full, but some numbers clash.' }
  }
  const count = `${left} ${left === 1 ? 'cell' : 'cells'} left`
  return clashes(game).size > 0
    ? { count: `${count} — `, note: 'some numbers clash' }
    : { count, note: '' }
}

/** The status line, in the same words at every difficulty. */
export function statusText(game: Game): string {
  const { count, note } = statusParts(game)
  return count + note
}

/**
 * What a screen reader hears for one cell. Takes the clash set so a caller
 * labelling all 81 cells computes it once.
 */
export function describeCell(
  game: Game,
  cell: number,
  clashing: ReadonlySet<number> = clashes(game),
): string {
  // The wording both Sudoku docs give, word for word, and the one Mini Sudoku
  // uses: a player who knows one game should hear the same thing in the
  // other. An entry is its bare digit; only a given is called out as one.
  const where = `row ${rowOf(cell) + 1}, column ${columnOf(cell) + 1}`
  const v = valueAt(game, cell)
  const what =
    v === null ? 'empty' : isGiven(game, cell) ? `given ${v}` : `${v}`
  return `${where}, ${what}${clashing.has(cell) ? ', conflicts' : ''}`
}
