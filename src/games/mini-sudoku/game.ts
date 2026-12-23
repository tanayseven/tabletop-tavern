import { arePeers, SHAPE, type Cell, type Grid, type Shape } from './grid'

/**
 * The rules of play: entering and erasing digits, clashes, and solving.
 *
 * Named `game.ts` rather than `board.ts`, after Advanced Tic Tac Toe: the
 * puzzle's givens and the player's entries are two layers over one grid, and
 * "board" alone would not say which.
 *
 * Nothing here knows the answer. The doc is explicit that entries are never
 * checked against the solution -- the game only reports what the player could
 * see for themselves -- so solving is defined purely as "full, with no clash",
 * which a puzzle with exactly one solution makes equivalent.
 */

export interface Game {
  /** The puzzle as dealt. Never changes during play. */
  readonly givens: Grid
  /** What is on the board now: the givens plus the player's entries. */
  readonly cells: Grid
  readonly shape: Shape
}

export function newGame(givens: Grid, shape: Shape = SHAPE): Game {
  return { givens: [...givens], cells: [...givens], shape }
}

/**
 * A game part-way through, from givens plus entries laid over the top. Givens
 * win where both are set, so a fixture can't overwrite one by accident.
 */
export function gameOf(
  givens: Grid,
  entries: Grid,
  shape: Shape = SHAPE,
): Game {
  return {
    givens: [...givens],
    cells: givens.map((given, i) => given ?? entries[i] ?? null),
    shape,
  }
}

export function isGiven(game: Game, index: number): boolean {
  return game.givens[index] !== null
}

/** A digit the player placed, as opposed to a given or an empty cell. */
export function isEntry(game: Game, index: number): boolean {
  return !isGiven(game, index) && game.cells[index] !== null
}

/**
 * Every cell whose digit also appears elsewhere in its row, column or box --
 * givens included, so the player can see what their entry collides with.
 */
export function conflicts(game: Game): Set<number> {
  const { cells, shape } = game
  const out = new Set<number>()
  cells.forEach((value, i) => {
    if (value !== null && shape.peers[i].some((j) => cells[j] === value)) {
      out.add(i)
    }
  })
  return out
}

export function cellsLeft(game: Game): number {
  return game.cells.filter((c) => c === null).length
}

/**
 * Full with nothing clashing. Because every puzzle has exactly one solution,
 * that grid *is* the solution, without ever looking the answer up.
 */
export function isSolved(game: Game): boolean {
  return cellsLeft(game) === 0 && conflicts(game).size === 0
}

/**
 * Places `digit` in the selected cell, replacing any entry there. Returns the
 * *same* game reference when nothing may change -- a given, a digit outside
 * 1..size, a solved puzzle, or the digit already being there -- so callers can
 * detect a no-op without duplicating the guards.
 */
export function enter(game: Game, index: number, digit: number): Game {
  if (!Number.isInteger(digit) || digit < 1 || digit > game.shape.size) {
    return game
  }
  return write(game, index, digit)
}

/** Empties a cell holding an entry. A given or an empty cell is left alone. */
export function erase(game: Game, index: number): Game {
  return write(game, index, null)
}

function write(game: Game, index: number, value: Cell): Game {
  if (index < 0 || index >= game.cells.length) return game
  if (isSolved(game) || isGiven(game, index)) return game
  if (game.cells[index] === value) return game

  const cells = [...game.cells]
  cells[index] = value
  return { ...game, cells }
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
  return conflicts(game).size > 0
    ? { count: `${count} — `, note: 'some numbers clash' }
    : { count, note: '' }
}

/** The status line, in the same words at every difficulty. */
export function statusText(game: Game): string {
  const { count, note } = statusParts(game)
  return count + note
}

/**
 * How a cell is highlighted given the current selection, strongest first: the
 * selected cell itself; another cell holding the same digit; a cell sharing
 * its row, column or box; or nothing. An empty selected cell highlights no
 * digits -- there is no digit to match.
 */
export type Highlight = 'selected' | 'same' | 'peer' | null

export function highlightOf(
  game: Game,
  selected: number | null,
  index: number,
): Highlight {
  if (selected === null) return null
  if (index === selected) return 'selected'
  const digit = game.cells[selected]
  if (digit !== null && game.cells[index] === digit) return 'same'
  if (arePeers(selected, index, game.shape)) return 'peer'
  return null
}
