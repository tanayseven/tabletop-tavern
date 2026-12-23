import {
  clueOf,
  columnCells,
  rowCells,
  sameClue,
  type Clue,
  type Puzzle,
} from './puzzle'

/**
 * What the player does to a puzzle: marks, clue feedback and solving.
 *
 * Nothing here ever looks at the hidden solution. Clues are compared with the
 * player's shaded cells only, so a line with its runs in the wrong place still
 * matches, and a grid that matches every clue is solved -- the puzzle has one
 * solution, so that grid *is* it.
 */

/** Crosses are the player's own notes; every rule treats them as blank. */
export type Mark = 'blank' | 'shaded' | 'crossed'

/** The switch under the grid. Space and Enter apply whichever is chosen. */
export type Tool = 'shade' | 'cross'

/** What one key or tap does to a cell. `clear` is Backspace and Delete. */
export type Action = Tool | 'clear'

export interface Game {
  readonly puzzle: Puzzle
  readonly marks: readonly Mark[]
}

export function newGame(puzzle: Puzzle): Game {
  return {
    puzzle,
    marks: Array<Mark>(puzzle.size * puzzle.size).fill('blank'),
  }
}

/**
 * `open` is neither: still being worked on, or wrong in a way the count
 * can't show.
 */
export type LineState = 'open' | 'matched' | 'over'

/** A line's state from its clue and the player's marks along it. */
export function lineState(clue: Clue, marks: readonly Mark[]): LineState {
  const line = marks.map((m) => m === 'shaded')
  const shaded = line.filter(Boolean).length
  const allowed = clue.reduce((sum, run) => sum + run, 0)
  if (shaded > allowed) return 'over'
  return sameClue(clueOf(line), clue) ? 'matched' : 'open'
}

export interface Lines {
  readonly rows: readonly LineState[]
  readonly columns: readonly LineState[]
}

export function lineStates(game: Game): Lines {
  const { size, rows, columns } = game.puzzle
  const along = (cells: number[]) => cells.map((i) => game.marks[i])
  return {
    rows: rows.map((clue, r) => lineState(clue, along(rowCells(size, r)))),
    columns: columns.map((clue, c) =>
      lineState(clue, along(columnCells(size, c))),
    ),
  }
}

/** Every row and every column matches its clue. Crosses are not needed. */
export function isSolved(game: Game): boolean {
  const { rows, columns } = lineStates(game)
  return [...rows, ...columns].every((s) => s === 'matched')
}

/**
 * The game after `action` on `cell`. A tool toggles: it puts its own mark on
 * a cell holding anything else, and takes it off a cell already holding it.
 * Returns the *same* game once the puzzle is solved, so the caller can tell a
 * refused mark from a real one.
 */
export function mark(game: Game, cell: number, action: Action): Game {
  if (isSolved(game)) return game
  const current = game.marks[cell]
  if (current === undefined) return game

  let next: Mark
  if (action === 'shade') next = current === 'shaded' ? 'blank' : 'shaded'
  else if (action === 'cross')
    next = current === 'crossed' ? 'blank' : 'crossed'
  else next = 'blank'
  if (next === current) return game

  const marks = [...game.marks]
  marks[cell] = next
  return { ...game, marks }
}

/** How many rows and columns match their clues. */
export function matchedLines(game: Game): { rows: number; columns: number } {
  const { rows, columns } = lineStates(game)
  return {
    rows: rows.filter((s) => s === 'matched').length,
    columns: columns.filter((s) => s === 'matched').length,
  }
}

/**
 * The status line in two halves: the count, which a screen may draw as a tile
 * instead, and what is worth saying besides. They join up as `statusText`.
 */
export function statusParts(game: Game): { count: string; note: string } {
  const { size } = game.puzzle
  const matched = matchedLines(game)
  if (matched.rows === size && matched.columns === size) {
    return { count: '', note: 'Solved!' }
  }

  const count =
    `${matched.rows} of ${size} rows and ${matched.columns} of ${size} ` +
    'columns match their clues.'
  const { rows, columns } = lineStates(game)
  return rows.includes('over') || columns.includes('over')
    ? { count: `${count} `, note: 'A line has too many shaded cells.' }
    : { count, note: '' }
}

export function statusText(game: Game): string {
  const { count, note } = statusParts(game)
  return count + note
}

// --- Screen-reader labels --------------------------------------------------

export function describeCell(game: Game, cell: number): string {
  const { size } = game.puzzle
  const row = Math.floor(cell / size) + 1
  const column = (cell % size) + 1
  return `Row ${row}, column ${column}, ${game.marks[cell]}`
}

export function describeClue(
  kind: 'row' | 'column',
  index: number,
  clue: Clue,
  state: LineState,
): string {
  const name = kind === 'row' ? 'Row' : 'Column'
  const suffix =
    state === 'matched'
      ? ', matched'
      : state === 'over'
        ? ', too many shaded cells'
        : ''
  return `${name} ${index + 1} clue: ${clue.join(' ')}${suffix}`
}

// --- Keyboard and layout ---------------------------------------------------

export type Direction = 'up' | 'down' | 'left' | 'right'

const DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

export type KeyCommand =
  { kind: 'move'; direction: Direction } | { kind: 'mark'; action: Action }

/**
 * What a key does on the grid, or `null` for every key that does nothing.
 * Space and Enter are absent on purpose: they reach the focused cell as a
 * click, which applies the current tool exactly as a tap would.
 */
export function commandForKey(key: string): KeyCommand | null {
  const direction = DIRECTIONS[key]
  if (direction) return { kind: 'move', direction }
  switch (key) {
    case 's':
    case 'S':
      return { kind: 'mark', action: 'shade' }
    case 'x':
    case 'X':
      return { kind: 'mark', action: 'cross' }
    case 'Backspace':
    case 'Delete':
      return { kind: 'mark', action: 'clear' }
    default:
      return null
  }
}

/** One step from `cell` on a `size`-wide grid, stopping at the edges. */
export function move(cell: number, direction: Direction, size: number): number {
  const row = Math.floor(cell / size)
  const column = cell % size
  switch (direction) {
    case 'up':
      return row > 0 ? cell - size : cell
    case 'down':
      return row < size - 1 ? cell + size : cell
    case 'left':
      return column > 0 ? cell - 1 : cell
    case 'right':
      return column < size - 1 ? cell + 1 : cell
  }
}

/**
 * True when a heavier guide line follows line `index` -- every five cells,
 * or every four on the 8 by 8 grid, and never along the outer edge. The 5 by
 * 5 grid is short enough to count without them.
 */
export function guideAfter(size: number, index: number): boolean {
  if (size <= 5) return false
  const every = size === 8 ? 4 : 5
  return (index + 1) % every === 0 && index + 1 < size
}
