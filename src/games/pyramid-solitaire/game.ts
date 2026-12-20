import type { Rng } from '../shared/difficulty'
import { cardId, fullPack, KING, type Card } from './cards'
import { shuffle } from '../shared/random'

/**
 * The rules of Pyramid Solitaire: the deal, which cards are available, what may
 * be removed, the stock and its passes, and how the game ends. Pure functions
 * over immutable values -- selection, messages and undo live in `table.ts`.
 *
 * Pyramid positions are numbered 0 to 27 from the top, left to right: row `r`
 * (0 is the top) holds `r + 1` cards, so its first position is `r(r+1)/2`.
 */

export const ROWS = 7
export const PYRAMID_SIZE = (ROWS * (ROWS + 1)) / 2

/** Values that remove a pair: Ace with Queen, 2 with Jack, and so on. */
export const TARGET = 13

/**
 * The game's "difficulty": how many times the player may go through the
 * stock. There are no computer players, so this is the one setting that
 * changes how often a deal can be won.
 */
export type Passes = 'relaxed' | 'standard' | 'strict'

export interface PassOption {
  id: Passes
  label: string
  blurb: string
  /** Passes through the stock allowed in all; `null` for no limit. */
  limit: number | null
}

export const PASS_OPTIONS: readonly PassOption[] = [
  {
    id: 'relaxed',
    label: 'Relaxed',
    blurb: 'Turn the waste back over as often as you like',
    limit: null,
  },
  {
    id: 'standard',
    label: 'Standard',
    blurb: 'Three passes through the stock',
    limit: 3,
  },
  {
    id: 'strict',
    label: 'Strict',
    blurb: 'One pass only: the classic, hardest form',
    limit: 1,
  },
]

export const DEFAULT_PASSES: Passes = 'standard'

export function passLimit(passes: Passes): number | null {
  return PASS_OPTIONS.find((option) => option.id === passes)!.limit
}

export interface Game {
  /** Indexed by position; `null` once that card has been removed. */
  readonly pyramid: readonly (Card | null)[]
  /** Face down. Index 0 is the next card to be turned. */
  readonly stock: readonly Card[]
  /** Face up. The last card is the top, and the only one available. */
  readonly waste: readonly Card[]
  /** Which pass through the stock this is, counting from 1. */
  readonly pass: number
  readonly passes: Passes
  /** The number this deal was shuffled from; `null` for a fixed layout. */
  readonly dealNumber: number | null
}

/** A card the player can point at: a pyramid position, or the waste's top. */
export type Ref = number | 'waste'

/** Row (0 = top) of a pyramid position. */
export function rowOf(position: number): number {
  let row = 0
  while (startOf(row + 1) <= position) row++
  return row
}

/** Index of a pyramid position within its row, from 0 at the left. */
export function columnOf(position: number): number {
  return position - startOf(rowOf(position))
}

export function positionAt(row: number, column: number): number {
  return startOf(row) + column
}

function startOf(row: number): number {
  return (row * (row + 1)) / 2
}

/**
 * The two cards that cover `position`: the ones just below it to the left and
 * right. A bottom-row card is covered by nothing.
 */
export function coverers(position: number): number[] {
  const row = rowOf(position)
  if (row === ROWS - 1) return []
  const column = columnOf(position)
  return [positionAt(row + 1, column), positionAt(row + 1, column + 1)]
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

/** The largest deal number handed out at random. */
export const MAX_DEAL_NUMBER = 999_999

export function randomDealNumber(rng: Rng): number {
  return 1 + Math.floor(rng() * MAX_DEAL_NUMBER)
}

/**
 * A small seeded generator (mulberry32). The deal number is the seed, so the
 * same number always shuffles the same pack -- on any level, and on any
 * machine, which `Math.random` could never promise.
 */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The shuffled pack for a deal number. */
export function packFor(dealNumber: number): Card[] {
  return shuffle(fullPack(), seeded(dealNumber * 7919 + 17))
}

/**
 * Lays a full pack out: the first 28 cards into the pyramid, top row first,
 * and the other 24 into the stock in order. Throws unless `pack` holds each of
 * the 52 cards exactly once.
 */
export function dealFrom(
  pack: readonly Card[],
  passes: Passes,
  dealNumber: number | null = null,
): Game {
  if (pack.length !== 52 || new Set(pack.map(cardId)).size !== 52) {
    throw new Error('A deal needs each of the 52 cards exactly once')
  }
  return {
    pyramid: pack.slice(0, PYRAMID_SIZE),
    stock: pack.slice(PYRAMID_SIZE),
    waste: [],
    pass: 1,
    passes,
    dealNumber,
  }
}

export function deal(dealNumber: number, passes: Passes): Game {
  return dealFrom(packFor(dealNumber), passes, dealNumber)
}

// ---------------------------------------------------------------------------
// What can be played
// ---------------------------------------------------------------------------

export function cardAt(game: Game, ref: Ref): Card | null {
  if (ref === 'waste') return game.waste[game.waste.length - 1] ?? null
  return game.pyramid[ref] ?? null
}

/**
 * A pyramid card is available once both cards that covered it are gone --
 * one is not enough. The top waste card is always available.
 */
export function isAvailable(game: Game, ref: Ref): boolean {
  if (ref === 'waste') return game.waste.length > 0
  if (game.pyramid[ref] === null) return false
  return coverers(ref).every((p) => game.pyramid[p] === null)
}

/** Every available card, pyramid positions first. */
export function availableRefs(game: Game): Ref[] {
  const refs: Ref[] = []
  for (let p = 0; p < PYRAMID_SIZE; p++) if (isAvailable(game, p)) refs.push(p)
  if (game.waste.length > 0) refs.push('waste')
  return refs
}

/**
 * Whether these cards may be removed together: a King alone, or two different
 * available cards whose values total 13. A card is never available while
 * anything covers it, so a card and its own last cover cannot pair.
 */
export function canRemove(game: Game, refs: readonly Ref[]): boolean {
  if (!refs.every((ref) => isAvailable(game, ref))) return false
  if (refs.length === 1) return cardAt(game, refs[0])!.rank === KING
  if (refs.length !== 2 || refs[0] === refs[1]) return false
  return cardAt(game, refs[0])!.rank + cardAt(game, refs[1])!.rank === TARGET
}

/** The game with `refs` removed, or the same game if that isn't allowed. */
export function remove(game: Game, refs: readonly Ref[]): Game {
  if (!canRemove(game, refs)) return game
  const pyramid = [...game.pyramid]
  let waste = game.waste
  for (const ref of refs) {
    if (ref === 'waste') waste = waste.slice(0, -1)
    else pyramid[ref] = null
  }
  return { ...game, pyramid, waste }
}

export function passesLeft(game: Game): boolean {
  const limit = passLimit(game.passes)
  return limit === null || game.pass < limit
}

export type StockTurn = 'turned' | 'recycled' | 'no-passes' | 'empty'

/**
 * What clicking the stock would do: turn its top card, turn the waste back
 * over to start the next pass, or nothing at all.
 */
export function stockTurn(game: Game): StockTurn {
  if (game.stock.length > 0) return 'turned'
  if (game.waste.length === 0) return 'empty'
  return passesLeft(game) ? 'recycled' : 'no-passes'
}

/**
 * Clicks the stock. Turning the waste back over keeps its order: the first
 * card turned last pass is the first one turned again.
 */
export function turnStock(game: Game): Game {
  switch (stockTurn(game)) {
    case 'turned':
      return {
        ...game,
        stock: game.stock.slice(1),
        waste: [...game.waste, game.stock[0]],
      }
    case 'recycled':
      return { ...game, stock: game.waste, waste: [], pass: game.pass + 1 }
    default:
      return game
  }
}

// ---------------------------------------------------------------------------
// How it ends
// ---------------------------------------------------------------------------

export function pyramidLeft(game: Game): number {
  return game.pyramid.filter((card) => card !== null).length
}

export function isWon(game: Game): boolean {
  return pyramidLeft(game) === 0
}

/**
 * True when no removal is possible now or ever again. Exact, so it never ends
 * a game that could still progress:
 *
 * - Nothing in the pyramid changes without a removal, so the available
 *   pyramid cards are fixed until one happens.
 * - Without a removal, the only cards that can still reach the top of the
 *   waste are the rest of the stock, plus the whole waste if another pass is
 *   allowed. Each of those reaches the top on its own, so it can only pair
 *   with an available pyramid card -- never with another card still to come.
 */
export function isStuck(game: Game): boolean {
  const available = availableRefs(game).map((ref) => cardAt(game, ref)!)
  for (let a = 0; a < available.length; a++) {
    if (available[a].rank === KING) return false
    for (let b = a + 1; b < available.length; b++) {
      if (available[a].rank + available[b].rank === TARGET) return false
    }
  }

  const pyramidValues = new Set<number>()
  for (let p = 0; p < PYRAMID_SIZE; p++) {
    if (isAvailable(game, p)) pyramidValues.add(game.pyramid[p]!.rank)
  }
  const toCome = passesLeft(game) ? [...game.stock, ...game.waste] : game.stock
  return !toCome.some(
    (card) => card.rank === KING || pyramidValues.has(TARGET - card.rank),
  )
}

export type Outcome = 'playing' | 'won' | 'lost'

/** A cleared pyramid wins, whatever is left in the stock and waste. */
export function outcome(game: Game): Outcome {
  if (isWon(game)) return 'won'
  return isStuck(game) ? 'lost' : 'playing'
}
