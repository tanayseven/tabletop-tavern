import { shortName, type Suit } from './cards'
import {
  finishStep,
  foundationTarget,
  isWon,
  move,
  picked,
  readyToFinish,
  turnStock,
  type Game,
  type Source,
  type Target,
} from './game'

/**
 * What the player is doing with the game: the select-then-place interaction,
 * undo, and the status line. Pure, like the rules under it, so every click the
 * design doc describes can be tested without rendering the table -- the
 * component only maps clicks onto these functions.
 */
export interface Table {
  readonly game: Game
  /** Earlier games, oldest first. Undo pops the last one back. */
  readonly past: readonly Game[]
  readonly selection: Source | null
  /** Why the last move was refused, or a short acknowledgement. */
  readonly message: string | null
}

export function newTable(game: Game): Table {
  return { game, past: [], selection: null, message: null }
}

/**
 * Nothing can be clicked once the game is won, or while it is finishing
 * itself -- at that point there is no decision left to make.
 */
export function isBusy(table: Table): boolean {
  return isWon(table.game) || readyToFinish(table.game)
}

export function canUndo(table: Table): boolean {
  return table.past.length > 0 && !isBusy(table)
}

function commit(table: Table, game: Game): Table {
  return {
    game,
    past: [...table.past, table.game],
    selection: null,
    message: null,
  }
}

function attempt(table: Table, source: Source, target: Target): Table {
  const outcome = move(table.game, source, target)
  if (outcome.ok) return commit(table, outcome.game)
  return { ...table, selection: null, message: outcome.reason }
}

function select(table: Table, source: Source): Table {
  return { ...table, selection: source, message: null }
}

function deselect(table: Table): Table {
  return { ...table, selection: null, message: 'Deselected.' }
}

/**
 * The selected card was clicked again: up to its foundation if it can go,
 * otherwise just deselect. A double-click is exactly this, which is why it
 * needs no handling of its own.
 */
function again(table: Table, source: Source): Table {
  const target = foundationTarget(table.game, source)
  return target ? attempt(table, source, target) : deselect(table)
}

/** Draws, or turns the waste back over. Always clears the selection first. */
export function clickStock(table: Table): Table {
  if (isBusy(table)) return table
  const game = turnStock(table.game)
  if (game === table.game) {
    return table.selection || table.message
      ? { ...table, selection: null, message: null }
      : table
  }
  return commit(table, game)
}

/** Only the top card of the waste can be clicked, in either draw. */
export function clickWaste(table: Table): Table {
  if (isBusy(table) || table.game.waste.length === 0) return table
  if (table.selection?.kind === 'waste') return again(table, table.selection)
  return select(table, { kind: 'waste' })
}

export function clickFoundation(table: Table, suit: Suit): Table {
  if (isBusy(table)) return table
  const { selection } = table
  if (selection?.kind === 'foundation' && selection.suit === suit) {
    return deselect(table)
  }
  if (selection) return attempt(table, selection, { kind: 'foundation', suit })
  if (table.game.foundations[suit].length === 0) return table
  return select(table, { kind: 'foundation', suit })
}

/**
 * A click anywhere on a column: on a card (`index`), or on the empty space of
 * an empty column (`index` null). With something selected from elsewhere,
 * any part of the column is a target -- small fanned cards make precise
 * clicks hard, so the whole column counts.
 */
export function clickColumn(
  table: Table,
  column: number,
  index: number | null,
): Table {
  if (isBusy(table)) return table
  const { selection } = table

  const fromHere = selection?.kind === 'tableau' && selection.column === column
  if (selection && !fromHere) {
    return attempt(table, selection, { kind: 'tableau', column })
  }
  if (index === null) return table
  if (selection?.kind === 'tableau' && selection.index === index) {
    return again(table, selection)
  }

  const card = table.game.tableau[column][index]
  if (!card.faceUp) {
    return { ...table, selection: null, message: 'That card is face down.' }
  }
  return select(table, { kind: 'tableau', column, index })
}

export function undo(table: Table): Table {
  if (!canUndo(table)) return table
  return {
    game: table.past[table.past.length - 1],
    past: table.past.slice(0, -1),
    selection: null,
    message: 'Undone.',
  }
}

/**
 * One card of the automatic finish. Not pushed onto the undo stack: the finish
 * always ends in a win, and undo is unavailable after a win anyway.
 */
export function finishOne(table: Table): Table {
  if (!readyToFinish(table.game)) return table
  const game = finishStep(table.game)
  if (game === table.game) return table
  return { ...table, game, selection: null, message: null }
}

/** Whether the card at a place is part of the current selection. */
export function isSelected(
  table: Table,
  place:
    | { kind: 'waste' }
    | { kind: 'foundation'; suit: Suit }
    | { kind: 'tableau'; column: number; index: number },
): boolean {
  const { selection } = table
  if (!selection || selection.kind !== place.kind) return false
  if (selection.kind === 'foundation' && place.kind === 'foundation') {
    return selection.suit === place.suit
  }
  if (selection.kind === 'tableau' && place.kind === 'tableau') {
    return selection.column === place.column && place.index >= selection.index
  }
  return true
}

const IDLE = 'Select a card, then where it should go.'

/** The status line: the win, a refusal, the selection, or what to do. */
export function statusText(table: Table): string {
  const { game } = table
  if (isWon(game)) {
    return `You won in ${game.moves} ${game.moves === 1 ? 'move' : 'moves'}!`
  }
  if (readyToFinish(game)) return 'Every card is face up — finishing the game…'
  if (table.message) return table.message
  if (table.selection) {
    const cards = picked(game, table.selection)
    if (cards.length === 0) return IDLE
    const name = shortName(cards[0])
    if (cards.length === 1) {
      return `Selected ${name} — choose where it goes, or select it again to send it up.`
    }
    const more = cards.length - 1
    return `Selected ${name} and ${more} ${more === 1 ? 'card' : 'cards'} on it — choose where they go.`
  }
  return IDLE
}
