import { cardFromCode, cardId, fullDeck, type Card } from './cards'
import { fromDeck, TABLEAU_SIZE, type Game } from './game'

/**
 * Fixed layouts for the tests. A spec names some tableau places, the pile
 * card, and cards to turn first or last from the stock; everything else is
 * filled from the deck in its plain order, so every fixture is an ordinary,
 * legal 52-card deal.
 */
export interface Spec {
  tableau?: Record<number, string>
  pile: string
  stockFirst?: string[]
  stockLast?: string[]
  connect?: boolean
}

export function deckFor(spec: Spec): Card[] {
  const used = new Set<string>()
  const claim = (code: string) => {
    const card = cardFromCode(code)
    used.add(cardId(card))
    return card
  }
  const tableau: (Card | null)[] = Array<Card | null>(TABLEAU_SIZE).fill(null)
  for (const [place, code] of Object.entries(spec.tableau ?? {})) {
    tableau[Number(place)] = claim(code)
  }
  const pile = claim(spec.pile)
  const first = (spec.stockFirst ?? []).map(claim)
  const last = (spec.stockLast ?? []).map(claim)
  const pool = fullDeck().filter((card) => !used.has(cardId(card)))
  const filled = tableau.map((card) => card ?? (pool.shift() as Card))
  return [...filled, pile, ...first, ...pool, ...last]
}

export function gameFor(spec: Spec): Game {
  return fromDeck(deckFor(spec), spec.connect ?? true, 1)
}

/**
 * The order to play every tableau place so that each is uncovered in time,
 * peak by peak with each tip last. `chainGame` deals ranks in this order one
 * above the last, so the whole tableau goes in a single run.
 */
export const CHAIN = [
  18, 19, 20, 21, 9, 10, 11, 3, 4, 0, 22, 23, 24, 12, 13, 14, 5, 6, 1, 25, 26,
  27, 15, 16, 17, 7, 8, 2,
]

/** A deal that wins in one unbroken run of 28, if played in `CHAIN` order. */
export function chainGame(connect = true): Game {
  const deck = fullDeck()
  const taken = new Map<number, number>()
  const take = (rank: number): string => {
    const n = taken.get(rank) ?? 0
    taken.set(rank, n + 1)
    return cardId(deck[n * 13 + rank - 1])
  }
  const tableau: Record<number, string> = {}
  const pile = take(1)
  let rank = 1
  for (const place of CHAIN) {
    rank = (rank % 13) + 1
    tableau[place] = take(rank)
  }
  return gameFor({ tableau, pile, connect })
}
