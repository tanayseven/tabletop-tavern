import {
  KING,
  RANK_LABELS,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  fullDeck,
  isRed,
  sameColour,
  seededRng,
  shortName,
  type Card,
  type Suit,
} from './cards'
import { shuffle } from '../shared/random'

/**
 * The rules of FreeCell: the deal, which moves are legal, the run limit, and
 * which cards are safe to send up on their own. Pure and immutable -- every
 * move returns a new game -- so it can be tested without rendering anything.
 * Selection, undo and the status line live a level up, in `table.ts`.
 */

export const COLUMN_COUNT = 8
/** The first four columns get seven cards and the last four get six. */
export const COLUMN_LENGTHS = [7, 7, 7, 7, 6, 6, 6, 6] as const
export const MIN_DEAL = 1
export const MAX_DEAL = 1_000_000

/** Fewer than two or more than four free cells are not offered. */
export type CellCount = 2 | 3 | 4

export interface CellOption {
  count: CellCount
  label: string
  blurb: string
}

/**
 * The only "difficulty" a game without an opponent has: how many free cells
 * there are, which is the rule that most changes how often a deal can be won.
 */
export const CELL_OPTIONS: readonly CellOption[] = [
  {
    count: 4,
    label: 'Four free cells',
    blurb: 'Standard. Nearly every deal can be won.',
  },
  {
    count: 3,
    label: 'Three free cells',
    blurb: 'Harder. Most deals can still be won, with more planning.',
  },
  {
    count: 2,
    label: 'Two free cells',
    blurb: 'Hardest. With two free cells, some deals cannot be won.',
  },
]

export interface Game {
  /** Index 0 of each column is the deepest card; the last is at the foot. */
  readonly columns: readonly (readonly Card[])[]
  /** One entry per free cell in play: four, three or two. */
  readonly cells: readonly (Card | null)[]
  /** The highest rank on each suit's foundation, indexed by suit; 0 if empty. */
  readonly foundations: readonly number[]
  /** Moves the player made. Automatic moves are never counted. */
  readonly moves: number
}

/** Where a move starts: a card in a column (with everything below it), or a free cell. */
export type Source =
  | { readonly kind: 'column'; readonly column: number; readonly index: number }
  | { readonly kind: 'cell'; readonly cell: number }

/**
 * Where a move ends. A column is a target as a whole: any card in it, or its
 * empty space, means "the foot of this column".
 */
export type Target =
  | { readonly kind: 'column'; readonly column: number }
  | { readonly kind: 'cell'; readonly cell: number }
  | { readonly kind: 'foundation'; readonly suit: Suit }

export type MoveOutcome =
  | { readonly ok: true; readonly game: Game }
  | { readonly ok: false; readonly reason: string }

/** Lays a deck out left to right, row by row, into 7, 7, 7, 7, 6, 6, 6, 6. */
export function layOut(deck: readonly Card[]): Card[][] {
  if (deck.length !== 52) throw new Error('A deal needs exactly 52 cards')
  const columns: Card[][] = Array.from({ length: COLUMN_COUNT }, () => [])
  deck.forEach((card, i) => columns[i % COLUMN_COUNT].push(card))
  return columns
}

export function isValidDeal(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_DEAL && n <= MAX_DEAL
}

/**
 * The layout for a deal number. The seed is spread by a large odd multiplier
 * so neighbouring numbers don't start the generator in neighbouring states.
 * This is the app's own shuffle: its numbers match no other program's, but
 * they must never change within the app.
 */
export function dealColumns(n: number): Card[][] {
  if (!isValidDeal(n)) throw new Error(`Not a deal number: ${n}`)
  const rng = seededRng(Math.imul(n, 2654435761))
  return layOut(shuffle(fullDeck(), rng))
}

/** A fresh game over `columns`, before any automatic moves. */
export function newGame(
  columns: readonly (readonly Card[])[],
  cellCount: CellCount = 4,
): Game {
  return {
    columns: columns.map((column) => [...column]),
    cells: Array<Card | null>(cellCount).fill(null),
    foundations: [0, 0, 0, 0],
    moves: 0,
  }
}

/** Each card one rank below the one above it, colours alternating. */
export function isOrderedRun(cards: readonly Card[]): boolean {
  return cards.every(
    (card, k) =>
      k === 0 ||
      (cards[k - 1].rank === card.rank + 1 && !sameColour(cards[k - 1], card)),
  )
}

export function emptyCells(game: Game): number {
  return game.cells.filter((card) => card === null).length
}

export function emptyColumns(game: Game): number {
  return game.columns.filter((column) => column.length === 0).length
}

/**
 * The longest run that could have been moved one card at a time: (empty free
 * cells + 1), doubled for every empty column. A column the run is going into
 * can't also be a parking space, so it doesn't count.
 */
export function runLimit(game: Game, intoEmpty: boolean): number {
  const columns = emptyColumns(game) - (intoEmpty ? 1 : 0)
  return (emptyCells(game) + 1) * 2 ** Math.max(0, columns)
}

/** The cards a source would pick up, or `null` if there is nothing there. */
export function picked(game: Game, source: Source): readonly Card[] | null {
  if (source.kind === 'cell') {
    const card = game.cells[source.cell]
    return card ? [card] : null
  }
  const column = game.columns[source.column]
  if (!column || source.index < 0 || source.index >= column.length) return null
  return column.slice(source.index)
}

export function fitsFoundation(game: Game, card: Card): boolean {
  return game.foundations[card.suit] === card.rank - 1
}

/**
 * Safe to send up: no card could ever need to be placed on it. That is true
 * of Aces and 2s, and of any card once both foundations of the other colour
 * hold the rank below it.
 */
export function isSafe(game: Game, card: Card): boolean {
  if (card.rank <= 2) return true
  const opposite: Suit[] = isRed(card) ? [0, 3] : [1, 2]
  return opposite.every((suit) => game.foundations[suit] >= card.rank - 1)
}

export function isWon(game: Game): boolean {
  return game.foundations.every((rank) => rank === KING)
}

/**
 * No card in any column lies on a card of lower rank. From here the game can
 * no longer be lost: the lowest card still needed is always free and always
 * safe, so auto-move alone carries it to the end.
 */
export function isSettled(game: Game): boolean {
  return game.columns.every((column) =>
    column.every((card, k) => k === 0 || card.rank <= column[k - 1].rank),
  )
}

function refuse(reason: string): MoveOutcome {
  return { ok: false, reason }
}

/** The game with the source's cards lifted off. */
function lift(game: Game, source: Source): Game {
  if (source.kind === 'cell') {
    const cells = [...game.cells]
    cells[source.cell] = null
    return { ...game, cells }
  }
  const columns = [...game.columns]
  columns[source.column] = columns[source.column].slice(0, source.index)
  return { ...game, columns }
}

function onFoundation(game: Game, card: Card): Game {
  const foundations = [...game.foundations]
  foundations[card.suit] = card.rank
  return { ...game, foundations }
}

/** Why `card` can't go on `foot`, or `null` if it can. */
function columnRefusal(card: Card, foot: Card): string | null {
  if (foot.rank !== card.rank + 1) {
    const needed = isRed(card) ? 'black' : 'red'
    return card.rank === KING
      ? `${shortName(card)} can only go into an empty column.`
      : `${shortName(card)} can't go on ${shortName(foot)}: it needs a ${needed} ${RANK_LABELS[card.rank]}.`
  }
  if (sameColour(card, foot)) {
    return `${shortName(card)} can't go on ${shortName(foot)}: colours must alternate, red on black or black on red.`
  }
  return null
}

/**
 * One player's move. Counts as one move whether it is a single card or a
 * whole run; automatic moves are left to `autoMoves` and never counted.
 */
export function move(game: Game, source: Source, target: Target): MoveOutcome {
  const cards = picked(game, source)
  if (!cards) return refuse('Select a card first.')
  if (!isOrderedRun(cards)) {
    return refuse("Those cards are not in order, so they can't move together.")
  }
  const card = cards[0]
  const lifted = lift(game, source)
  const counted = (next: Game): MoveOutcome => ({
    ok: true,
    game: { ...next, moves: game.moves + 1 },
  })

  if (target.kind === 'foundation') {
    if (cards.length > 1) {
      return refuse('Only one card at a time can go to a foundation.')
    }
    if (card.suit !== target.suit) {
      return refuse(
        `${shortName(card)} belongs on the ${SUIT_NAMES[card.suit]} foundation.`,
      )
    }
    if (!fitsFoundation(game, card)) {
      const next = game.foundations[target.suit]
      return refuse(
        `The ${SUIT_NAMES[target.suit]} foundation needs the ` +
          `${RANK_LABELS[next]}${SUIT_SYMBOLS[target.suit]} next.`,
      )
    }
    return counted(onFoundation(lifted, card))
  }

  if (target.kind === 'cell') {
    if (game.cells[target.cell] !== null) {
      return refuse('That free cell already holds a card.')
    }
    if (cards.length > 1) return refuse('A free cell holds only one card.')
    const cells = [...lifted.cells]
    cells[target.cell] = card
    return counted({ ...lifted, cells })
  }

  if (source.kind === 'column' && source.column === target.column) {
    return refuse('Those cards are already in that column.')
  }
  const column = game.columns[target.column]
  const intoEmpty = column.length === 0
  if (!intoEmpty) {
    const why = columnRefusal(card, column[column.length - 1])
    if (why) return refuse(why)
  }
  const limit = runLimit(game, intoEmpty)
  if (cards.length > limit) {
    const where = intoEmpty ? ' into an empty column' : ''
    return refuse(
      `Not enough room to move ${cards.length} cards${where}: ` +
        `at most ${limit} can move right now.`,
    )
  }
  const columns = [...lifted.columns]
  columns[target.column] = [...column, ...cards]
  return counted({ ...lifted, columns })
}

/**
 * Sends safe cards up one at a time until none is left, columns before free
 * cells, left to right. Returns the cards in the order they went, so the
 * status line can name them.
 */
export function autoMoves(game: Game): { game: Game; sent: Card[] } {
  const sent: Card[] = []
  let current = game
  for (;;) {
    const ready = (card: Card | null | undefined): card is Card =>
      !!card && fitsFoundation(current, card) && isSafe(current, card)

    const column = current.columns.findIndex((c) => ready(c[c.length - 1]))
    if (column >= 0) {
      const cards = current.columns[column]
      const card = cards[cards.length - 1]
      const source: Source = { kind: 'column', column, index: cards.length - 1 }
      current = onFoundation(lift(current, source), card)
      sent.push(card)
      continue
    }
    const cell = current.cells.findIndex(ready)
    if (cell >= 0) {
      const card = current.cells[cell] as Card
      current = onFoundation(lift(current, { kind: 'cell', cell }), card)
      sent.push(card)
      continue
    }
    return { game: current, sent }
  }
}

/** How many cards are on the foundations. */
export function cardsUp(game: Game): number {
  return game.foundations.reduce((sum, rank) => sum + rank, 0)
}
