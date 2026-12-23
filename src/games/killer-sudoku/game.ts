import {
  CELLS,
  cageIndex,
  cageSides,
  columnOf,
  PEERS,
  rowOf,
  sees,
  SIZE,
  type Cage,
  type Digit,
  type Grid,
  type Sides,
  type Value,
} from './grid'
import type { Puzzle, PuzzleDifficulty } from './puzzle'

/**
 * A puzzle in play: its cages and the player's entries. There are no givens
 * -- every cell starts empty and every cell can be changed -- so the entries
 * are the whole board.
 *
 * Deliberately no copy of the solution here. Entries are never checked against
 * the answer -- the game only reports what the player could see for
 * themselves -- and keeping the answer out of the state makes that a property
 * of the types rather than a promise.
 */
export interface Game {
  readonly cages: readonly Cage[]
  /** For each cell, the index of its cage in `cages`. */
  readonly cageOf: readonly number[]
  readonly entries: Grid
  readonly difficulty: PuzzleDifficulty
}

export function newGame(puzzle: Puzzle): Game {
  return gameOf(puzzle.cages, undefined, puzzle.difficulty)
}

/** Builds a game straight from cages and entries -- for fixed positions and tests. */
export function gameOf(
  cages: readonly Cage[],
  entries: Grid = Array<Value>(CELLS).fill(null),
  difficulty: PuzzleDifficulty = 'medium',
): Game {
  return { cages, cageOf: cageIndex(cages), entries, difficulty }
}

export function valueAt(game: Game, cell: number): Value {
  return game.entries[cell]
}

export function cageOfCell(game: Game, cell: number): Cage {
  return game.cages[game.cageOf[cell]]
}

/** True for the cage's first cell -- the leftmost of its top row -- where its total is drawn. */
export function isCageHead(game: Game, cell: number): boolean {
  return cageOfCell(game, cell).cells[0] === cell
}

/** The sides of `cell` its cage's outline runs along. */
export function outline(game: Game, cell: number): Sides {
  return cageSides(game.cageOf, cell)
}

/**
 * Every cell whose digit also appears elsewhere in its row, column, box or
 * cage. A cage clash counts even when the two cells share nothing else, since
 * a cage may bend across all three.
 */
export function clashes(game: Game): ReadonlySet<number> {
  const out = new Set<number>()
  for (let i = 0; i < CELLS; i++) {
    const v = game.entries[i]
    if (v === null) continue
    const repeats =
      PEERS[i].some((j) => game.entries[j] === v) ||
      cageOfCell(game, i).cells.some((j) => j !== i && game.entries[j] === v)
    if (repeats) out.add(i)
  }
  return out
}

/**
 * Whether a cage visibly fails to add up: its digits already come to more
 * than its total, or every cell is filled and they come to anything else. A
 * cage still short of its total is never marked, even if it can no longer
 * reach it -- spotting that is the player's job.
 */
export function cageFails(game: Game, cage: Cage): boolean {
  let sum = 0
  let filled = 0
  for (const i of cage.cells) {
    const v = game.entries[i]
    if (v === null) continue
    sum += v
    filled++
  }
  return (
    sum > cage.total || (filled === cage.cells.length && sum !== cage.total)
  )
}

/** The indices of every cage that does not add up. */
export function badCages(game: Game): ReadonlySet<number> {
  const out = new Set<number>()
  game.cages.forEach((cage, k) => {
    if (cageFails(game, cage)) out.add(k)
  })
  return out
}

export function cellsLeft(game: Game): number {
  return game.entries.filter((v) => v === null).length
}

/**
 * Solved the moment every cell is filled, nothing clashes and every cage adds
 * up. With exactly one solution, that grid *is* the solution, so there is
 * nothing to compare with.
 */
export function isSolved(game: Game): boolean {
  return (
    cellsLeft(game) === 0 &&
    clashes(game).size === 0 &&
    badCages(game).size === 0
  )
}

/**
 * Places `digit` in `cell`, replacing any digit there. Returns the *same*
 * game when nothing changes -- the cell already holds it, or the puzzle is
 * solved -- so callers can spot a no-op. A clashing digit, or one that breaks
 * a cage, is allowed; the game points it out instead.
 */
export function enter(game: Game, cell: number, digit: Digit): Game {
  if (isSolved(game) || game.entries[cell] === digit) return game
  const entries = [...game.entries]
  entries[cell] = digit
  return { ...game, entries }
}

/** Empties `cell`. A solved board, or an empty cell, is left alone. */
export function erase(game: Game, cell: number): Game {
  if (isSolved(game) || game.entries[cell] === null) return game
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

export type Highlight = 'selected' | 'same' | 'cage' | 'peer' | null

/**
 * How `cell` is lit given the selection, strongest first: the selected cell
 * itself, another cell holding the same digit, the rest of its cage, then a
 * faint tint for sharing its row, column or box. The cage tint is new in this
 * game -- cages bend, so seeing the whole of one at a glance matters. An
 * empty selection lights no digits.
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
  if (game.cageOf[cell] === game.cageOf[selected]) return 'cage'
  if (sees(cell, selected)) return 'peer'
  return null
}

/**
 * The status line in two halves: the count, which a screen may draw as a tile
 * instead, and what is worth saying besides. They join up as `statusText`.
 */
export function statusParts(game: Game): { count: string; note: string } {
  if (isSolved(game)) return { count: '', note: 'Solved!' }
  const issues: string[] = []
  if (clashes(game).size > 0) issues.push('some numbers clash')
  const bad = badCages(game).size
  if (bad === 1) issues.push('a cage does not add up')
  if (bad > 1) issues.push('some cages do not add up')
  const note = issues.join(' and ')

  const left = cellsLeft(game)
  // A full grid that is not solved always has at least one issue.
  if (left === 0) return { count: '', note: `The grid is full, but ${note}.` }
  const count = `${left} ${left === 1 ? 'cell' : 'cells'} left`
  return { count: note ? `${count} — ` : count, note }
}

/** The status line, in the same words at every difficulty. */
export function statusText(game: Game): string {
  const { count, note } = statusParts(game)
  return count + note
}

/**
 * What a screen reader hears for one cell: where it is, its digit, any clash,
 * and its cage's size and total, and whether that cage adds up. Takes the
 * clash and cage sets so a caller labelling all 81 cells computes them once.
 */
export function describeCell(
  game: Game,
  cell: number,
  clashing: ReadonlySet<number> = clashes(game),
  failing: ReadonlySet<number> = badCages(game),
): string {
  // The wording Sudoku uses, with the cage added: a player who knows one game
  // should hear the same thing in the other.
  const where = `row ${rowOf(cell) + 1}, column ${columnOf(cell) + 1}`
  const v = valueAt(game, cell)
  const k = game.cageOf[cell]
  const { cells, total } = game.cages[k]
  const size = cells.length
  return (
    `${where}, ${v ?? 'empty'}` +
    (clashing.has(cell) ? ', conflicts' : '') +
    `, cage of ${size} ${size === 1 ? 'cell' : 'cells'} totalling ${total}` +
    (failing.has(k) ? ', cage does not add up' : '')
  )
}
