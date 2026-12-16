import { ACE, cardId, KING, numberedDeck, type Card } from './cards'

/**
 * The rules of TriPeaks. Every function here is pure: a move returns a new
 * game and never touches the one it was given.
 *
 * Named `game.ts` after Advanced Tic Tac Toe's rules module; the cards
 * themselves live in `cards.ts`, and the words the player reads in `text.ts`.
 */

/** Cards in the tableau: rows of 3, 6, 9 and 10. */
export const TABLEAU_SIZE = 28
export const STOCK_SIZE = 23
/** The first three places are the peaks' tips; playing one clears that peak. */
export const PEAK_COUNT = 3

/** Bonus for the first and second peaks cleared, and for the third. */
export const PEAK_BONUS = 15
export const LAST_PEAK_BONUS = 30
/** On a win, each card still in the stock scores this. */
export const STOCK_CARD_BONUS = 5

/** Deal numbers run from 1 to this; anything else is not a deal. */
export const MAX_DEAL = 999_999

/**
 * Where a tableau place sits and which two places cover it. Rows count from
 * the top (0) to the bottom row (3); `x` is the left edge in card widths, so
 * every row overlaps the one below it by half a card both ways.
 */
export interface Place {
  readonly row: number
  readonly x: number
  /** The places just below that half cover this one; empty on the bottom row. */
  readonly coveredBy: readonly number[]
}

function layout(): Place[] {
  const places: Place[] = []
  // The three tips, one per peak.
  for (let p = 0; p < 3; p++) {
    places.push({ row: 0, x: 3 * p + 1.5, coveredBy: [3 + 2 * p, 4 + 2 * p] })
  }
  // Two under each tip.
  for (let k = 0; k < 6; k++) {
    const peak = Math.floor(k / 2)
    const side = k % 2
    const below = 9 + 3 * peak + side
    places.push({
      row: 1,
      x: 3 * peak + side + 1,
      coveredBy: [below, below + 1],
    })
  }
  // Nine across, each covered by two of the ten in the bottom row.
  for (let j = 0; j < 9; j++) {
    places.push({ row: 2, x: j + 0.5, coveredBy: [18 + j, 19 + j] })
  }
  for (let i = 0; i < 10; i++) places.push({ row: 3, x: i, coveredBy: [] })
  return places
}

export const PLACES: readonly Place[] = layout()

/**
 * Whether King and Ace connect. TriPeaks has no opponent, so this stands in
 * for the difficulty the other games choose.
 */
export interface ConnectOption {
  connect: boolean
  label: string
  blurb: string
}

export const CONNECT_OPTIONS: readonly ConnectOption[] = [
  {
    connect: true,
    label: 'King and Ace connect',
    blurb: 'The usual rule: an Ace goes on a King, and a King on an Ace.',
  },
  {
    connect: false,
    label: "King and Ace don't connect",
    blurb: 'Harder: the ranks stop at both ends.',
  },
]

export type Result = 'playing' | 'won' | 'lost'

export interface Game {
  readonly deal: number
  readonly connect: boolean
  /** Indexed by place; `null` once that card has been played. */
  readonly tableau: readonly (Card | null)[]
  /** The last card is the top, the only one that matters. */
  readonly pile: readonly Card[]
  /** Face down; the first card is the next to be turned. */
  readonly stock: readonly Card[]
  readonly score: number
  /** Tableau cards played since the last stock turn. */
  readonly run: number
  readonly peaksCleared: number
  /** What the cards left in the stock added on a win; 0 otherwise. */
  readonly stockBonus: number
  readonly result: Result
}

/**
 * A game from a deck in deal order: 28 tableau cards by place, then the pile,
 * then the stock from its top down. Throws unless the deck is exactly the 52
 * cards, once each, so a bad fixture fails loudly.
 */
export function fromDeck(
  deck: readonly Card[],
  connect: boolean,
  deal = 0,
): Game {
  if (deck.length !== 52 || new Set(deck.map(cardId)).size !== 52) {
    throw new Error('A deal must use each of the 52 cards exactly once')
  }
  return {
    deal,
    connect,
    tableau: deck.slice(0, TABLEAU_SIZE),
    pile: [deck[TABLEAU_SIZE]],
    stock: deck.slice(TABLEAU_SIZE + 1),
    score: 0,
    run: 0,
    peaksCleared: 0,
    stockBonus: 0,
    result: 'playing',
  }
}

/**
 * The numbered deal. The option is not part of the shuffle, so changing it
 * never changes the cards a number deals.
 */
export function dealGame(deal: number, connect: boolean): Game {
  return fromDeck(numberedDeck(deal), connect, deal)
}

export function isValidDeal(deal: number): boolean {
  return Number.isInteger(deal) && deal >= 1 && deal <= MAX_DEAL
}

/** The deal after `deal`, wrapping round at the top. */
export function nextDeal(deal: number): number {
  return deal >= MAX_DEAL ? 1 : deal + 1
}

export function topOfPile(game: Game): Card {
  return game.pile[game.pile.length - 1]
}

/** A card is face up exactly when it is still there and nothing covers it. */
export function isFaceUp(game: Game, place: number): boolean {
  return (
    game.tableau[place] !== null &&
    PLACES[place].coveredBy.every((below) => game.tableau[below] === null)
  )
}

/** Whether a card of rank `card` may go on a pile showing rank `pile`. */
export function fits(card: number, pile: number, connect: boolean): boolean {
  const gap = Math.abs(card - pile)
  return gap === 1 || (connect && gap === KING - ACE)
}

/** The ranks that would go on `pile`: the one below, then the one above. */
export function fittingRanks(pile: number, connect: boolean): number[] {
  const ranks: number[] = []
  if (pile > ACE) ranks.push(pile - 1)
  else if (connect) ranks.push(KING)
  if (pile < KING) ranks.push(pile + 1)
  else if (connect) ranks.push(ACE)
  return ranks
}

/** Places whose card could be played right now. */
export function playablePlaces(game: Game): number[] {
  if (game.result !== 'playing') return []
  const top = topOfPile(game).rank
  const places: number[] = []
  game.tableau.forEach((card, place) => {
    if (card && isFaceUp(game, place) && fits(card.rank, top, game.connect)) {
      places.push(place)
    }
  })
  return places
}

export type Refusal =
  /** The game has ended; nothing more can be played. */
  | 'over'
  /** No card there, or a card that is still covered. */
  | 'face-down'
  /** Same rank, or more than one apart. */
  | 'not-adjacent'
  /** King on Ace or Ace on King, with the ranks not connecting. */
  | 'king-ace'
  | 'stock-empty'

export type Outcome =
  | {
      readonly kind: 'played'
      readonly game: Game
      readonly card: Card
      /** What the card scored as part of its run. */
      readonly points: number
      /** The peak bonus, or 0 if this card was not a tip. */
      readonly bonus: number
    }
  | { readonly kind: 'turned'; readonly game: Game; readonly card: Card }
  | {
      readonly kind: 'refused'
      readonly game: Game
      readonly reason: Refusal
      /** The card that was refused, and the pile card it was refused on. */
      readonly card?: Card
      readonly pile?: Card
    }

/** Plays the tableau card at `place` onto the pile, if it fits. */
export function play(game: Game, place: number): Outcome {
  if (game.result !== 'playing') {
    return { kind: 'refused', game, reason: 'over' }
  }
  const card = game.tableau[place]
  if (!card || !isFaceUp(game, place)) {
    return { kind: 'refused', game, reason: 'face-down' }
  }
  const pile = topOfPile(game)
  if (!fits(card.rank, pile.rank, game.connect)) {
    const kingAce = Math.abs(card.rank - pile.rank) === KING - ACE
    return {
      kind: 'refused',
      game,
      reason: kingAce ? 'king-ace' : 'not-adjacent',
      card,
      pile,
    }
  }

  const run = game.run + 1
  const isTip = place < PEAK_COUNT
  const peaksCleared = game.peaksCleared + (isTip ? 1 : 0)
  const bonus = !isTip
    ? 0
    : peaksCleared === PEAK_COUNT
      ? LAST_PEAK_BONUS
      : PEAK_BONUS
  const next: Game = {
    ...game,
    tableau: game.tableau.map((c, i) => (i === place ? null : c)),
    pile: [...game.pile, card],
    run,
    score: game.score + run + bonus,
    peaksCleared,
  }
  return { kind: 'played', game: settle(next), card, points: run, bonus }
}

/**
 * Turns the top card of the stock onto the pile. Allowed at any time, even
 * when a tableau card would fit; it ends the run and scores nothing.
 */
export function turnStock(game: Game): Outcome {
  if (game.result !== 'playing') {
    return { kind: 'refused', game, reason: 'over' }
  }
  if (game.stock.length === 0) {
    return { kind: 'refused', game, reason: 'stock-empty' }
  }
  const [card, ...stock] = game.stock
  const next: Game = { ...game, stock, pile: [...game.pile, card], run: 0 }
  return { kind: 'turned', game: settle(next), card }
}

/**
 * Decides the result straight after a move. Clearing the tableau wins, with
 * the stock bonus; an empty stock with nothing that fits loses. While the
 * stock has cards the game is never over -- a card can always be turned.
 */
function settle(game: Game): Game {
  if (game.tableau.every((card) => card === null)) {
    const stockBonus = STOCK_CARD_BONUS * game.stock.length
    return {
      ...game,
      result: 'won',
      stockBonus,
      score: game.score + stockBonus,
    }
  }
  if (game.stock.length === 0 && playablePlaces(game).length === 0) {
    return { ...game, result: 'lost' }
  }
  return game
}
