import { shortName, type Card, type Suit } from './cards'
import {
  autoMoves,
  fitsFoundation,
  isOrderedRun,
  isWon,
  move,
  newGame,
  picked,
  type CellCount,
  type Game,
  type Source,
  type Target,
} from './game'

/**
 * What the player is doing with the game: the select-then-place interaction,
 * auto-move, undo, restart and the status line. Pure, like the rules under
 * it, so every click the design doc describes can be tested without
 * rendering the table -- the component only maps clicks onto these functions.
 */
export interface Table {
  readonly game: Game
  /** The deal as dealt, before any automatic moves: what Restart returns to. */
  readonly start: readonly (readonly Card[])[]
  /** The deal number, shown on screen; `null` for a prepared test layout. */
  readonly deal: number | null
  /** Earlier games, oldest first. Undo pops the last one back. */
  readonly past: readonly Game[]
  readonly selection: Source | null
  /** What just happened, or why a move was refused. */
  readonly message: string | null
  readonly auto: boolean
}

export interface TableOptions {
  cellCount?: CellCount
  auto?: boolean
  deal?: number | null
}

const IDLE = 'Select a card, then where it should go.'

/** "2♦ went up on its own." -- or nothing, if nothing went up. */
function wentUp(sent: readonly Card[]): string {
  if (sent.length === 0) return ''
  const names = sent.map(shortName).join(', ')
  return ` ${names} went up on ${sent.length > 1 ? 'their' : 'its'} own.`
}

/** The game after auto-move, if it is on, and what went up. */
function settle(game: Game, auto: boolean): { game: Game; sent: Card[] } {
  return auto && !isWon(game) ? autoMoves(game) : { game, sent: [] }
}

/**
 * A fresh table over `columns`. Safe cards showing at the deal go up straight
 * away when auto-move is on; they are part of the deal, so Undo never takes
 * them back.
 */
export function newTable(
  columns: readonly (readonly Card[])[],
  { cellCount = 4, auto = true, deal = null }: TableOptions = {},
): Table {
  const { game, sent } = settle(newGame(columns, cellCount), auto)
  const opening = deal === null ? IDLE : `Deal ${deal}. ${IDLE}`
  return {
    game,
    start: columns,
    deal,
    past: [],
    selection: null,
    message: (opening + wentUp(sent)).trim(),
    auto,
  }
}

export function cellCount(table: Table): CellCount {
  return table.game.cells.length as CellCount
}

export function canUndo(table: Table): boolean {
  return table.past.length > 0 && !isWon(table.game)
}

export function statusText(table: Table): string {
  if (isWon(table.game)) {
    const { moves } = table.game
    return `You won in ${moves} move${moves === 1 ? '' : 's'}!`
  }
  return table.message ?? IDLE
}

/** Whether a card is part of the current selection. */
export function isSelected(table: Table, place: Source): boolean {
  const s = table.selection
  if (!s || s.kind !== place.kind) return false
  if (s.kind === 'cell') return place.kind === 'cell' && s.cell === place.cell
  return (
    place.kind === 'column' &&
    s.column === place.column &&
    place.index >= s.index
  )
}

function refuse(table: Table, reason: string): Table {
  return { ...table, selection: null, message: reason }
}

function attempt(table: Table, source: Source, target: Target): Table {
  const cards = picked(table.game, source)
  const outcome = move(table.game, source, target)
  if (!outcome.ok || !cards) {
    return refuse(table, outcome.ok ? 'Select a card first.' : outcome.reason)
  }
  const { game, sent } = settle(outcome.game, table.auto)
  return {
    ...table,
    game,
    past: [...table.past, table.game],
    selection: null,
    message: describe(cards, target) + wentUp(sent),
  }
}

function describe(cards: readonly Card[], target: Target): string {
  const card = shortName(cards[0])
  switch (target.kind) {
    case 'foundation':
      return `${card} went up to its foundation.`
    case 'cell':
      return `${card} went to free cell ${target.cell + 1}.`
    case 'column':
      return cards.length > 1
        ? `Moved ${cards.length} cards to column ${target.column + 1}.`
        : `${card} moved to column ${target.column + 1}.`
  }
}

function select(table: Table, source: Source): Table {
  const cards = picked(table.game, source)
  if (!cards) return refuse(table, 'Select a card first.')
  if (!isOrderedRun(cards)) {
    return refuse(
      table,
      "Those cards are not in order, so they can't move together.",
    )
  }
  const what =
    cards.length > 1
      ? `${cards.length} cards, ${shortName(cards[0])} down to ` +
        shortName(cards[cards.length - 1])
      : shortName(cards[0])
  return { ...table, selection: source, message: `Selected ${what}.` }
}

/**
 * The selected card was clicked again: up to its foundation if it fits;
 * otherwise, from a column, into the first empty free cell; otherwise
 * deselected with the reason. A double-click is exactly this, which is why it
 * needs no handling of its own. A selected run is just deselected.
 */
function again(table: Table, source: Source): Table {
  const cards = picked(table.game, source)
  if (!cards || cards.length > 1) return refuse(table, 'Deselected.')
  const card = cards[0]
  if (fitsFoundation(table.game, card)) {
    return attempt(table, source, { kind: 'foundation', suit: card.suit })
  }
  const free = table.game.cells.indexOf(null)
  if (source.kind === 'column' && free >= 0) {
    return attempt(table, source, { kind: 'cell', cell: free })
  }
  const name = shortName(card)
  return refuse(
    table,
    source.kind === 'cell'
      ? `${name} can't go up yet. Deselected.`
      : `No room for ${name}: it can't go up yet and every free cell is full.`,
  )
}

/**
 * A click anywhere on a column: on a card (`index`), or on an empty column
 * (`index` null). With a card selected elsewhere the whole column is a
 * target -- fanned strips are small, so the click can land anywhere in it.
 * A click on another card of the selected card's own column changes the
 * selection to that card.
 */
export function clickColumn(
  table: Table,
  column: number,
  index: number | null,
): Table {
  if (isWon(table.game)) return table
  const s = table.selection
  if (!s || (s.kind === 'column' && s.column === column && s.index !== index)) {
    if (index === null) return refuse(table, 'Select a card first.')
    return select(table, { kind: 'column', column, index })
  }
  if (s.kind === 'column' && s.column === column) return again(table, s)
  return attempt(table, s, { kind: 'column', column })
}

export function clickCell(table: Table, cell: number): Table {
  if (isWon(table.game)) return table
  const s = table.selection
  if (!s) {
    if (table.game.cells[cell] === null) {
      return refuse(table, 'Select a card first.')
    }
    return select(table, { kind: 'cell', cell })
  }
  if (s.kind === 'cell' && s.cell === cell) return again(table, s)
  return attempt(table, s, { kind: 'cell', cell })
}

/** Cards on a foundation stay there, so a foundation is only ever a target. */
export function clickFoundation(table: Table, suit: Suit): Table {
  if (isWon(table.game)) return table
  if (!table.selection) {
    return refuse(
      table,
      table.game.foundations[suit] > 0
        ? 'Cards on a foundation stay there.'
        : 'Select a card first.',
    )
  }
  return attempt(table, table.selection, { kind: 'foundation', suit })
}

/**
 * Takes back the last move together with the automatic moves it set off: the
 * snapshot was taken before both. Not available once the game is won.
 */
export function undo(table: Table): Table {
  if (!canUndo(table)) return table
  const previous = table.past[table.past.length - 1]
  // Auto-move may have been switched on since that snapshot; it applies to
  // every position the player sees, including one brought back by Undo.
  const { game, sent } = settle(previous, table.auto)
  return {
    ...table,
    game,
    past: table.past.slice(0, -1),
    selection: null,
    message: `Undone.${wentUp(sent)}`,
  }
}

/** The same deal as dealt, with the counter at zero; settings unchanged. */
export function restart(table: Table): Table {
  const fresh = newTable(table.start, {
    cellCount: cellCount(table),
    auto: table.auto,
    deal: table.deal,
  })
  return { ...fresh, message: 'The deal is back as it was dealt.' }
}

/**
 * The number of free cells can't change mid-game: a new count always starts
 * the same deal again from the beginning.
 */
export function withCellCount(table: Table, count: CellCount): Table {
  const fresh = newTable(table.start, {
    cellCount: count,
    auto: table.auto,
    deal: table.deal,
  })
  return { ...fresh, message: `Same deal again, with ${count} free cells.` }
}

/** Takes effect at once: turning it on sends up whatever is safe right now. */
export function setAuto(table: Table, auto: boolean): Table {
  if (!auto) {
    return { ...table, auto, selection: null, message: 'Auto-move is off.' }
  }
  const { game, sent } = settle(table.game, true)
  return {
    ...table,
    game,
    auto,
    selection: null,
    message: `Auto-move is on.${wentUp(sent)}`,
  }
}
