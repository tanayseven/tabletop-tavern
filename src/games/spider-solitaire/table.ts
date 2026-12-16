import { longName, SUIT_NAMES, type Suit } from './cards'
import {
  dealRow,
  dealsLeft,
  isWon,
  move,
  pickUpError,
  RUNS_TO_WIN,
  type Game,
} from './game'

/**
 * What the player is doing with the game: the select-then-place interaction,
 * undo, and the status line. Pure, like the rules under it, so every click the
 * design doc describes can be tested without rendering the table -- the
 * component only maps clicks onto these functions.
 */

/** A face-up card and every card on top of it. */
export interface Selection {
  readonly column: number
  readonly index: number
}

export interface Table {
  readonly game: Game
  /** Earlier games, oldest first. Undo pops the last one back. */
  readonly past: readonly Game[]
  readonly selection: Selection | null
  /** What the last click did, or why it was refused. */
  readonly message: string | null
}

export function newTable(game: Game): Table {
  return { game, past: [], selection: null, message: null }
}

/** Back to the deal, one step at a time -- but not once the game is won. */
export function canUndo(table: Table): boolean {
  return table.past.length > 0 && !isWon(table.game)
}

function commit(table: Table, game: Game, message: string): Table {
  return {
    game,
    past: [...table.past, table.game],
    selection: null,
    message,
  }
}

function refuse(table: Table, reason: string): Table {
  return { ...table, selection: null, message: reason }
}

/** ` A run of spades is complete and leaves the table (3 of 8).` per run. */
function runsText(game: Game, runs: readonly Suit[]): string {
  const before = game.completed.length - runs.length
  return runs
    .map(
      (suit, i) =>
        ` A run of ${SUIT_NAMES[suit]} is complete and leaves the table` +
        ` (${before + i + 1} of ${RUNS_TO_WIN}).`,
    )
    .join('')
}

function attempt(table: Table, selection: Selection, to: number): Table {
  const { column: from, index } = selection
  const outcome = move(table.game, from, index, to)
  if (!outcome.ok) return refuse(table, outcome.reason)

  const { moved, flipped, runs, game } = outcome
  const what =
    moved.length === 1 ? `the ${longName(moved[0])}` : `${moved.length} cards`
  const message =
    `Moved ${what} to column ${to + 1}.` +
    (flipped ? ` A face-down card in column ${from + 1} turned over.` : '') +
    runsText(game, runs)
  return commit(table, game, message)
}

function select(table: Table, column: number, index: number): Table {
  if (table.game.tableau[column]?.[index]?.faceUp === false) {
    return refuse(table, 'Face-down cards cannot be selected.')
  }
  const reason = pickUpError(table.game, column, index)
  if (reason) return refuse(table, reason)
  return { ...table, selection: { column, index }, message: null }
}

/**
 * A click on a card. With cards selected in another column, any card of this
 * one is the target -- fanned cards are small, so the whole column counts.
 * Within the selected column, the selected card deselects and any other
 * face-up card is selected instead.
 */
export function clickCard(table: Table, column: number, index: number): Table {
  if (isWon(table.game)) return table
  const { selection } = table
  if (selection && selection.column !== column) {
    return attempt(table, selection, column)
  }
  if (selection && selection.index === index) {
    return { ...table, selection: null, message: 'Selection cleared.' }
  }
  return select(table, column, index)
}

/** A click on the space of an empty column. */
export function clickEmpty(table: Table, column: number): Table {
  if (isWon(table.game)) return table
  if (table.selection) return attempt(table, table.selection, column)
  return {
    ...table,
    message: `Column ${column + 1} is empty. Select a card first, then choose this column.`,
  }
}

/** Deals a row of ten, or says why not. Always clears the selection first. */
export function clickStock(table: Table): Table {
  if (isWon(table.game)) return table
  const outcome = dealRow(table.game)
  if (!outcome.ok) return refuse(table, outcome.reason)

  const left = dealsLeft(outcome.game)
  const message =
    'Dealt a row of ten. ' +
    (left === 0
      ? 'The stock is empty.'
      : `${left} ${left === 1 ? 'deal' : 'deals'} left.`) +
    runsText(outcome.game, outcome.runs)
  return commit(table, outcome.game, message)
}

export function undo(table: Table): Table {
  if (!canUndo(table)) return table
  return {
    game: table.past[table.past.length - 1],
    past: table.past.slice(0, -1),
    selection: null,
    message: 'Took back the last move.',
  }
}

/** Whether the card at `index` of `column` is part of the selection. */
export function isSelected(
  table: Table,
  column: number,
  index: number,
): boolean {
  const { selection } = table
  return (
    selection !== null &&
    selection.column === column &&
    index >= selection.index
  )
}

export const IDLE = 'Select a face-up card, or click the stock to deal a row.'

/** The status line: the win, the last click's result, the selection, or what to do. */
export function statusText(table: Table): string {
  const { game } = table
  if (isWon(game)) {
    const moves = `${game.moves} ${game.moves === 1 ? 'move' : 'moves'}`
    return `All eight runs are complete. You won in ${moves}.`
  }
  if (table.selection) {
    const { column, index } = table.selection
    const cards = game.tableau[column]
    const more = cards.length - index - 1
    const rest =
      more === 0 ? '' : ` and ${more} ${more === 1 ? 'card' : 'cards'} on it`
    return `Selected the ${longName(cards[index])}${rest}. Choose a column to move to.`
  }
  return table.message ?? IDLE
}
