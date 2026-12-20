import type { Rng } from '../shared/difficulty'
import {
  ACE,
  KING,
  longName,
  spiderDeck,
  withArticle,
  withFace,
  type Card,
  type Suit,
  type SuitCount,
} from './cards'
import { shuffle } from '../shared/random'

/**
 * The rules of Spider. Every function here is pure: a move returns a new game
 * and never touches the one it was given, which is what makes undo a plain
 * stack of earlier games.
 *
 * Named `game.ts` after Advanced Tic Tac Toe's and Solitaire's rules modules;
 * the cards themselves live in `cards.ts`.
 */

export const COLUMN_COUNT = 10
/** Cards dealt from the stock at once: one onto every column. */
export const DEAL_SIZE = COLUMN_COUNT
/** Eight complete King-to-Ace runs make up the 104 cards. */
export const RUNS_TO_WIN = 8
/** Six cards in each of the first four columns, five in the other six. */
const INITIAL_COUNTS = [6, 6, 6, 6, 5, 5, 5, 5, 5, 5] as const

export interface SuitOption {
  suits: SuitCount
  label: string
  blurb: string
}

/**
 * Spider has no opponent, so the number of suits stands in for the difficulty
 * the other games choose.
 */
export const SUIT_OPTIONS: readonly SuitOption[] = [
  {
    suits: 1,
    label: 'One suit',
    blurb: 'All spades. Every legal build is a useful one. The easiest.',
  },
  {
    suits: 2,
    label: 'Two suits',
    blurb: 'Spades and hearts. Mixed runs must be untangled before they move.',
  },
  {
    suits: 4,
    label: 'Four suits',
    blurb: 'All four suits. Many deals cannot be won. The hardest.',
  },
]

export interface Game {
  readonly suits: SuitCount
  /** Ten columns; the last card of each is the one on top. */
  readonly tableau: readonly (readonly Card[])[]
  /** Face down. The first ten cards are the next row to be dealt. */
  readonly stock: readonly Card[]
  /** The suit of each run that has left the table, in the order it left. */
  readonly completed: readonly Suit[]
  readonly moves: number
}

/** A fresh shuffle, laid out round by round across the columns. */
export function deal(suits: SuitCount, rng: Rng): Game {
  const deck = shuffle(spiderDeck(suits), rng)
  const tableau: Card[][] = INITIAL_COUNTS.map(() => [])
  let next = 0
  for (let round = 0; round < INITIAL_COUNTS[0]; round++) {
    tableau.forEach((column, c) => {
      if (column.length < INITIAL_COUNTS[c]) column.push(deck[next++])
    })
  }
  return {
    suits,
    tableau: tableau.map((column) => flipTop(column)),
    stock: deck.slice(next),
    completed: [],
    moves: 0,
  }
}

/**
 * A game from a prepared layout, for tests and the component's `start` prop.
 * Missing columns are empty, and the cards are taken as given -- a fixture
 * doesn't have to add up to 104.
 */
export function gameOf(spec: {
  tableau: readonly (readonly Card[])[]
  stock?: readonly Card[]
  completed?: readonly Suit[]
  suits?: SuitCount
  moves?: number
}): Game {
  return {
    suits: spec.suits ?? 1,
    tableau: Array.from({ length: COLUMN_COUNT }, (_, c) => [
      ...(spec.tableau[c] ?? []),
    ]),
    stock: [...(spec.stock ?? [])],
    completed: [...(spec.completed ?? [])],
    moves: spec.moves ?? 0,
  }
}

export function isWon(game: Game): boolean {
  return game.completed.length >= RUNS_TO_WIN
}

/** Whole rows of ten left in the stock. */
export function dealsLeft(game: Game): number {
  return Math.floor(game.stock.length / DEAL_SIZE)
}

/** Turns the last card of a column face up if it is face down. */
function flipTop(column: readonly Card[]): Card[] {
  if (column.length === 0) return [...column]
  const top = column[column.length - 1]
  return [...column.slice(0, -1), withFace(top, true)]
}

function topIsFaceDown(column: readonly Card[]): boolean {
  const top = column[column.length - 1]
  return top !== undefined && !top.faceUp
}

/**
 * Why the cards from `index` to the end of a column cannot be picked up, or
 * `null` if they can: they must all be face up, of one suit, and in order.
 */
export function pickUpError(
  game: Game,
  column: number,
  index: number,
): string | null {
  const cards = game.tableau[column] ?? []
  const first = cards[index]
  if (!first) return 'There is no card there.'
  if (!first.faceUp) return 'Face-down cards cannot be moved.'
  for (let i = index + 1; i < cards.length; i++) {
    const below = cards[i - 1]
    const above = cards[i]
    if (above.suit !== below.suit || above.rank !== below.rank - 1) {
      return (
        'Only cards of one suit in order can move together: ' +
        `the ${longName(below)} has the ${longName(above)} on it.`
      )
    }
  }
  return null
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * Why `card` cannot go onto column `to`, or `null` if it can: onto a card one
 * rank higher of any suit, or into an empty column.
 */
export function placeError(game: Game, card: Card, to: number): string | null {
  const target = game.tableau[to]
  if (!target) return 'There is no column there.'
  if (target.length === 0) return null
  const top = target[target.length - 1]
  if (top.rank === card.rank + 1) return null
  if (top.rank === ACE) return 'Nothing can go on an Ace.'
  if (card.rank === KING) return 'A King can only go into an empty column.'
  return (
    `${capitalise(withArticle(card.rank))} can only go on ` +
    `${withArticle(card.rank + 1)}, of any suit, or into an empty column.`
  )
}

/** The last thirteen cards of a column, if they are King to Ace in one suit. */
function finishedRun(column: readonly Card[]): Suit | null {
  if (column.length < KING) return null
  const run = column.slice(-KING)
  const suit = run[0].suit
  const whole = run.every(
    (card, i) => card.faceUp && card.suit === suit && card.rank === KING - i,
  )
  return whole ? suit : null
}

/**
 * Takes a finished run off each listed column, turning up whatever it
 * uncovers, and returns the suits that left in column order.
 */
function collectRuns(tableau: Card[][], columns: readonly number[]): Suit[] {
  const runs: Suit[] = []
  for (const c of columns) {
    const suit = finishedRun(tableau[c])
    if (suit === null) continue
    tableau[c] = flipTop(tableau[c].slice(0, -KING))
    runs.push(suit)
  }
  return runs
}

export type MoveOutcome =
  | {
      ok: true
      game: Game
      /** The cards that moved, in column order. */
      moved: readonly Card[]
      /** Whether a face-down card was turned up in the column moved from. */
      flipped: boolean
      /** Runs that left the table as a result. */
      runs: readonly Suit[]
    }
  | { ok: false; reason: string }

/** Moves the cards from `index` to the end of column `from` onto `to`. */
export function move(
  game: Game,
  from: number,
  index: number,
  to: number,
): MoveOutcome {
  if (isWon(game)) return { ok: false, reason: 'The game is already won.' }
  if (from === to) {
    return { ok: false, reason: 'Those cards are already in that column.' }
  }
  const pickUp = pickUpError(game, from, index)
  if (pickUp) return { ok: false, reason: pickUp }
  const moved = game.tableau[from].slice(index)
  const place = placeError(game, moved[0], to)
  if (place) return { ok: false, reason: place }

  const tableau = game.tableau.map((column) => [...column])
  const left = tableau[from].slice(0, index)
  const flipped = topIsFaceDown(left)
  tableau[from] = flipTop(left)
  tableau[to] = [...tableau[to], ...moved]
  const runs = collectRuns(tableau, [to])

  return {
    ok: true,
    game: {
      ...game,
      tableau,
      completed: [...game.completed, ...runs],
      moves: game.moves + 1,
    },
    moved,
    flipped,
    runs,
  }
}

/** Why the stock can't be dealt right now, or `null` if it can. */
export function dealError(game: Game): string | null {
  if (isWon(game)) return 'The game is already won.'
  if (dealsLeft(game) === 0) return 'No deals are left in the stock.'
  if (game.tableau.some((column) => column.length === 0)) {
    return 'Every column needs at least one card before you can deal.'
  }
  return null
}

export type DealOutcome =
  | { ok: true; game: Game; runs: readonly Suit[] }
  | { ok: false; reason: string }

/**
 * One card face up onto every column, first to tenth. A card dealt can be the
 * Ace that finishes a run, so every column is checked afterwards -- one deal
 * can finish several.
 */
export function dealRow(game: Game): DealOutcome {
  const reason = dealError(game)
  if (reason) return { ok: false, reason }

  const row = game.stock.slice(0, DEAL_SIZE)
  const tableau = game.tableau.map((column, c) => [
    ...column,
    withFace(row[c], true),
  ])
  const runs = collectRuns(
    tableau,
    tableau.map((_, c) => c),
  )
  return {
    ok: true,
    game: {
      ...game,
      tableau,
      stock: game.stock.slice(DEAL_SIZE),
      completed: [...game.completed, ...runs],
      moves: game.moves + 1,
    },
    runs,
  }
}
