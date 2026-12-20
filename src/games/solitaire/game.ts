import type { Rng } from '../shared/difficulty'
import {
  fullDeck,
  KING,
  RANK_LABELS,
  sameColour,
  shortName,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  SUITS,
  withFace,
  type Card,
  type Suit,
} from './cards'
import { shuffle } from '../shared/random'

/**
 * The rules of Klondike. Every function here is pure: a move returns a new
 * game and never touches the one it was given, which is what makes undo a
 * plain stack of earlier games.
 *
 * Named `game.ts` after Advanced Tic Tac Toe's rules module; the playing
 * pieces themselves live in `cards.ts`.
 */

export const COLUMN_COUNT = 7

/**
 * How many cards one click on the stock turns over. Solitaire has no opponent,
 * so this stands in for the difficulty the other games choose.
 */
export type Draw = 1 | 3

export interface DrawOption {
  draw: Draw
  label: string
  blurb: string
}

export const DRAW_OPTIONS: readonly DrawOption[] = [
  {
    draw: 1,
    label: 'Draw One',
    blurb: 'Turn one card at a time. Every card comes round on every pass.',
  },
  {
    draw: 3,
    label: 'Draw Three',
    blurb: 'Turn three at a time; only the last can be played. Harder.',
  },
]

export interface Game {
  /** Face down; the last card is the top, the next to be turned. */
  readonly stock: readonly Card[]
  /** Face up; the last card is the top, the only one that can be played. */
  readonly waste: readonly Card[]
  /** One pile per suit, indexed by `Suit`, built Ace first. */
  readonly foundations: readonly (readonly Card[])[]
  /** Seven columns; the last card of each is the one on top. */
  readonly tableau: readonly (readonly Card[])[]
  readonly draw: Draw
  /** Every move, draw and turn of the waste counts one. Undo takes it back. */
  readonly moves: number
}

/** Where a selection is picked up from. */
export type Source =
  | { readonly kind: 'waste' }
  | { readonly kind: 'foundation'; readonly suit: Suit }
  /** `index` is the first card of the run; everything on top of it goes too. */
  | {
      readonly kind: 'tableau'
      readonly column: number
      readonly index: number
    }

/** Where a selection is put down. */
export type Target =
  | { readonly kind: 'foundation'; readonly suit: Suit }
  | { readonly kind: 'tableau'; readonly column: number }

/** A move either happens, or is refused with a reason for the status line. */
export type Outcome =
  | { readonly ok: true; readonly game: Game }
  | { readonly ok: false; readonly reason: string }

function last<T>(items: readonly T[]): T | undefined {
  return items[items.length - 1]
}

/** Turns the last card of a column face up, if it is face down. */
function exposeTop(column: readonly Card[]): Card[] {
  const top = last(column)
  if (!top || top.faceUp) return [...column]
  return [...column.slice(0, -1), withFace(top, true)]
}

/**
 * Shuffles a fresh deck and lays it out: one card in the first column up to
 * seven in the last, only the last of each face up, and the 24 left over as
 * the stock.
 */
export function deal(draw: Draw, rng: Rng = Math.random): Game {
  const deck = shuffle(fullDeck(), rng)
  const tableau: Card[][] = []
  let next = 0
  for (let column = 0; column < COLUMN_COUNT; column++) {
    tableau.push(exposeTop(deck.slice(next, next + column + 1)))
    next += column + 1
  }
  return {
    stock: deck.slice(next),
    waste: [],
    foundations: SUITS.map(() => []),
    tableau,
    draw,
    moves: 0,
  }
}

/**
 * Builds a game from a prepared layout, for tests and fixed positions. The
 * stock is forced face down, the waste face up and every column's last card
 * face up, so a fixture can't describe a table the rules would never produce.
 * Foundations are given as how many cards of each suit are already up.
 */
export function gameOf(init: {
  stock?: readonly Card[]
  waste?: readonly Card[]
  foundations?: Partial<Record<Suit, number>>
  tableau?: readonly (readonly Card[])[]
  draw?: Draw
  moves?: number
}): Game {
  return {
    stock: (init.stock ?? []).map((card) => withFace(card, false)),
    waste: (init.waste ?? []).map((card) => withFace(card, true)),
    foundations: SUITS.map((suit) =>
      Array.from({ length: init.foundations?.[suit] ?? 0 }, (_, i) => ({
        rank: i + 1,
        suit,
        faceUp: true,
      })),
    ),
    tableau: Array.from({ length: COLUMN_COUNT }, (_, column) =>
      exposeTop(init.tableau?.[column] ?? []),
    ),
    draw: init.draw ?? 1,
    moves: init.moves ?? 0,
  }
}

/**
 * The cards a source would pick up: the top of the waste or a foundation, or
 * a run from a column. Empty if there is nothing there or the run starts on a
 * face-down card, which can never be moved.
 */
export function picked(game: Game, source: Source): readonly Card[] {
  switch (source.kind) {
    case 'waste': {
      const top = last(game.waste)
      return top ? [top] : []
    }
    case 'foundation': {
      const top = last(game.foundations[source.suit])
      return top ? [top] : []
    }
    case 'tableau': {
      const run = game.tableau[source.column].slice(source.index)
      return run.length && run[0].faceUp ? run : []
    }
  }
}

/** Why `card` can't go on the end of `column`, or `null` if it can. */
export function buildProblem(
  card: Card,
  column: readonly Card[],
): string | null {
  const under = last(column)
  if (!under) {
    return card.rank === KING
      ? null
      : 'Only a King can go into an empty column.'
  }
  if (!under.faceUp) return 'Cards can only go on a face-up card.'
  if (sameColour(card, under)) {
    return `${shortName(card)} can't go on ${shortName(under)}: it needs the opposite colour.`
  }
  if (under.rank !== card.rank + 1) {
    return `${shortName(card)} can't go on ${shortName(under)}: it needs a card one rank higher.`
  }
  return null
}

/** Why `card` can't go up onto `suit`'s foundation, or `null` if it can. */
export function foundationProblem(
  game: Game,
  card: Card,
  suit: Suit,
): string | null {
  const symbol = SUIT_SYMBOLS[suit]
  if (card.suit !== suit) {
    return `Only ${SUIT_NAMES[suit]} go on the ${symbol} foundation.`
  }
  const height = game.foundations[suit].length
  if (height === KING) return `The ${symbol} foundation is already complete.`
  if (card.rank !== height + 1) {
    return `The ${symbol} foundation needs the ${RANK_LABELS[height]}${symbol} next.`
  }
  return null
}

/** The game with `count` cards lifted off `source`. */
function without(game: Game, source: Source, count: number): Game {
  switch (source.kind) {
    case 'waste':
      return { ...game, waste: game.waste.slice(0, -count) }
    case 'foundation': {
      const foundations = [...game.foundations]
      foundations[source.suit] = foundations[source.suit].slice(0, -count)
      return { ...game, foundations }
    }
    case 'tableau': {
      const tableau = [...game.tableau]
      const column = tableau[source.column]
      // A face-down card left on top turns over straight away -- only that
      // one, never the cards under it.
      tableau[source.column] = exposeTop(column.slice(0, column.length - count))
      return { ...game, tableau }
    }
  }
}

function onto(game: Game, target: Target, cards: readonly Card[]): Game {
  if (target.kind === 'foundation') {
    const foundations = [...game.foundations]
    foundations[target.suit] = [...foundations[target.suit], ...cards]
    return { ...game, foundations }
  }
  const tableau = [...game.tableau]
  tableau[target.column] = [...tableau[target.column], ...cards]
  return { ...game, tableau }
}

/**
 * Moves the cards at `source` to `target`, or says why not. A successful move
 * counts one on the move counter, and turns up any face-down card it leaves
 * on top of a column.
 */
export function move(game: Game, source: Source, target: Target): Outcome {
  const cards = picked(game, source)
  if (cards.length === 0) return { ok: false, reason: 'Nothing is selected.' }

  if (target.kind === 'foundation') {
    if (source.kind === 'foundation') {
      return { ok: false, reason: 'That card is already on a foundation.' }
    }
    if (cards.length > 1) {
      return {
        ok: false,
        reason: 'Only one card at a time can go to a foundation.',
      }
    }
    const problem = foundationProblem(game, cards[0], target.suit)
    if (problem) return { ok: false, reason: problem }
  } else {
    if (source.kind === 'tableau' && source.column === target.column) {
      return { ok: false, reason: 'That card is already in that column.' }
    }
    const problem = buildProblem(cards[0], game.tableau[target.column])
    if (problem) return { ok: false, reason: problem }
  }

  const moved = onto(without(game, source, cards.length), target, cards)
  return { ok: true, game: { ...moved, moves: game.moves + 1 } }
}

/**
 * The foundation a source's card would go up to, if it can go up right now.
 * Foundations are fixed to a suit, so there is never more than one answer --
 * which is what keeps "select it again to send it up" unambiguous.
 */
export function foundationTarget(game: Game, source: Source): Target | null {
  if (source.kind === 'foundation') return null
  const cards = picked(game, source)
  if (cards.length !== 1) return null
  const card = cards[0]
  if (foundationProblem(game, card, card.suit)) return null
  return { kind: 'foundation', suit: card.suit }
}

/**
 * One click on the stock: turns one or three cards onto the waste, in the
 * order they come off, or -- once the stock is empty -- turns the whole waste
 * back over as a new stock in the same order. Returns the *same* game if both
 * are empty, so the caller can tell nothing happened.
 */
export function turnStock(game: Game): Game {
  if (game.stock.length > 0) {
    const count = Math.min(game.draw, game.stock.length)
    // Taken off the top one at a time, so the first card turned ends up
    // underneath and the last one on top.
    const turned = game.stock
      .slice(-count)
      .reverse()
      .map((card) => withFace(card, true))
    return {
      ...game,
      stock: game.stock.slice(0, -count),
      waste: [...game.waste, ...turned],
      moves: game.moves + 1,
    }
  }
  if (game.waste.length > 0) {
    return {
      ...game,
      stock: [...game.waste].reverse().map((card) => withFace(card, false)),
      waste: [],
      moves: game.moves + 1,
    }
  }
  return game
}

export function isWon(game: Game): boolean {
  return game.foundations.every((pile) => pile.length === KING)
}

/**
 * True once the game can no longer be lost: nothing left in the stock or
 * waste and every card on the table face up. From here it finishes itself.
 */
export function readyToFinish(game: Game): boolean {
  return (
    !isWon(game) &&
    game.stock.length === 0 &&
    game.waste.length === 0 &&
    game.tableau.every((column) => column.every((card) => card.faceUp))
  )
}

/**
 * One step of the automatic finish: the lowest card that can go up, goes up.
 * Returns the *same* game if no card can, which a real game never reaches --
 * every column is then a descending run, so the lowest card left is always on
 * top of one.
 */
export function finishStep(game: Game): Game {
  let best: number | null = null
  game.tableau.forEach((column, index) => {
    const top = last(column)
    if (!top || foundationProblem(game, top, top.suit)) return
    if (best === null || top.rank < last(game.tableau[best])!.rank) {
      best = index
    }
  })
  if (best === null) return game

  const column: number = best
  const card = last(game.tableau[column])!
  const outcome = move(
    game,
    { kind: 'tableau', column, index: game.tableau[column].length - 1 },
    { kind: 'foundation', suit: card.suit },
  )
  return outcome.ok ? outcome.game : game
}

/** Every card in the game, wherever it is. Used to check nothing is lost. */
export function allCards(game: Game): Card[] {
  return [
    ...game.stock,
    ...game.waste,
    ...game.foundations.flat(),
    ...game.tableau.flat(),
  ]
}
