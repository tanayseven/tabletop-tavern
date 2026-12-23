import { reversed, segment, type Puzzle } from './puzzle'

/**
 * Playing a puzzle: choosing a start letter, finishing a selection, the found
 * words, and what the status line says. Pure functions over an immutable
 * `Game`; the component only renders it and forwards taps and keys.
 */

/** What happened last, which is all the status line needs. */
export type Outcome =
  | { kind: 'new' }
  | { kind: 'started'; cell: number }
  | { kind: 'cancelled' }
  | { kind: 'found'; word: string }
  | { kind: 'already'; word: string }
  | { kind: 'none'; from: number; to: number }
  | { kind: 'crooked' }

export interface Game {
  readonly puzzle: Puzzle
  /** Found words, in the order they were found. */
  readonly found: readonly string[]
  /** The letter a selection started on, or `null` when none is under way. */
  readonly start: number | null
  readonly last: Outcome
}

export function newGame(puzzle: Puzzle): Game {
  return { puzzle, found: [], start: null, last: { kind: 'new' } }
}

export function isSolved(game: Game): boolean {
  return game.found.length === game.puzzle.placements.length
}

/**
 * What a selection between two letters amounts to. Either end can come first:
 * the letters are matched forwards and backwards against the list.
 */
export function judge(
  game: Game,
  a: number,
  b: number,
): Extract<Outcome, { kind: 'found' | 'already' | 'none' | 'crooked' }> {
  const { puzzle } = game
  const cells = segment(puzzle.size, a, b)
  if (!cells) return { kind: 'crooked' }
  const text = cells.map((k) => puzzle.letters[k]).join('')
  const back = reversed(text)
  const hit = puzzle.placements.find((p) => p.word === text || p.word === back)
  // The text alone could in principle match a word that is hidden elsewhere,
  // so the cells must be the word's own cells, in either order.
  if (!hit || !sameLine(hit.cells, cells)) {
    return { kind: 'none', from: a, to: b }
  }
  return game.found.includes(hit.word)
    ? { kind: 'already', word: hit.word }
    : { kind: 'found', word: hit.word }
}

function sameLine(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false
  const forwards = a.every((k, i) => k === b[i])
  return forwards || a.every((k, i) => k === b[b.length - 1 - i])
}

/**
 * Finishes a selection from `a` to `b` -- by a second tap, or by a drag. Any
 * start letter already chosen is dropped. A solved puzzle is returned as is.
 */
export function select(game: Game, a: number, b: number): Game {
  if (isSolved(game)) return game
  const outcome = judge(game, a, b)
  const found =
    outcome.kind === 'found' ? [...game.found, outcome.word] : game.found
  return { ...game, found, start: null, last: outcome }
}

/**
 * A tap on a letter: starts a selection, cancels it (the same letter again),
 * or finishes it (any other letter). A solved puzzle ignores taps.
 */
export function tap(game: Game, cell: number): Game {
  if (isSolved(game)) return game
  if (game.start === null) {
    return { ...game, start: cell, last: { kind: 'started', cell } }
  }
  if (game.start === cell) return cancel(game)
  return select(game, game.start, cell)
}

/** Drops a started selection. Nothing to cancel returns the game unchanged. */
export function cancel(game: Game): Game {
  if (game.start === null || isSolved(game)) return game
  return { ...game, start: null, last: { kind: 'cancelled' } }
}

/** Every cell that belongs to a found word. */
export function foundCells(game: Game): Set<number> {
  const cells = new Set<number>()
  for (const p of game.puzzle.placements) {
    if (game.found.includes(p.word)) p.cells.forEach((k) => cells.add(k))
  }
  return cells
}

/** "row 2, column 5 (K)", counting from 1. */
export function where(game: Game, cell: number): string {
  const { size, letters } = game.puzzle
  const row = Math.floor(cell / size) + 1
  const column = (cell % size) + 1
  return `row ${row}, column ${column} (${letters[cell]})`
}

/**
 * The status line in two halves: the running count, which a screen may draw as a tile
 * instead, and what is worth saying besides. The note comes first in `statusText`.
 */
export function statusParts(game: Game): { count: string; note: string } {
  const total = game.puzzle.placements.length
  if (isSolved(game))
    return { note: `All ${total} words found. Puzzle solved!`, count: '' }
  const last = game.last
  switch (last.kind) {
    case 'new':
      return {
        note: `Find ${total} words. Tap a word's first letter, then its last.`,
        count: '',
      }
    case 'started':
      return {
        note: `Started at ${where(game, last.cell)}. Tap the word's last letter, or this one again to cancel.`,
        count: '',
      }
    case 'cancelled':
      return { note: 'Selection cancelled.', count: '' }
    case 'found':
      return {
        note: `Found ${last.word}!`,
        count: ` ${game.found.length} of ${total} words.`,
      }
    case 'already':
      return { note: `You have already found ${last.word}.`, count: '' }
    case 'none':
      return {
        note: `No word from the list runs from ${where(game, last.from)} to ${where(game, last.to)}.`,
        count: '',
      }
    case 'crooked':
      return {
        note: 'Words run in straight lines only: across, down or diagonally. Try again.',
        count: '',
      }
  }
}

export function statusText(game: Game): string {
  const { note, count } = statusParts(game)
  return note + count
}

/** The heading over the word list: the theme and the running count. */
export function progressText(game: Game): string {
  const total = game.puzzle.placements.length
  return `${game.puzzle.theme} — ${game.found.length} of ${total} found`
}

/** A letter's accessible name: where it is, what it is, and its marks. */
export function describeCell(game: Game, cell: number): string {
  const { size, letters } = game.puzzle
  const row = Math.floor(cell / size) + 1
  const column = (cell % size) + 1
  let label = `Row ${row}, column ${column}, ${letters[cell]}`
  if (foundCells(game).has(cell)) label += ', found'
  if (game.start === cell) label += ', selection start'
  return label
}

// --- Keyboard ---------------------------------------------------------------

export type Arrow = 'up' | 'down' | 'left' | 'right'

export type KeyCommand =
  { kind: 'move'; direction: Arrow } | { kind: 'mark' } | { kind: 'cancel' }

/** Arrow keys move, Enter or Space marks a letter, Escape cancels. */
export function commandForKey(key: string): KeyCommand | null {
  switch (key) {
    case 'ArrowUp':
      return { kind: 'move', direction: 'up' }
    case 'ArrowDown':
      return { kind: 'move', direction: 'down' }
    case 'ArrowLeft':
      return { kind: 'move', direction: 'left' }
    case 'ArrowRight':
      return { kind: 'move', direction: 'right' }
    case 'Enter':
    case ' ':
      return { kind: 'mark' }
    case 'Escape':
      return { kind: 'cancel' }
    default:
      return null
  }
}

/** The neighbouring cell, stopping at the edges rather than wrapping. */
export function move(cell: number, direction: Arrow, size: number): number {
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
