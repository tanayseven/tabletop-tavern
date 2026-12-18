import { soloNetGame } from '../../lib/net/solo'
import { KING, RANK_LABELS, shortName, type Card } from './cards'
import {
  canRemove,
  cardAt,
  deal,
  isAvailable,
  isStuck,
  isWon,
  PASS_OPTIONS,
  PYRAMID_SIZE,
  pyramidLeft,
  randomDealNumber,
  remove,
  TARGET,
  turnStock,
  type Game,
  type Passes,
  type Ref,
} from './game'

/**
 * Pyramid Solitaire online, over the rules in `game.ts`. `soloNetGame` adds
 * race and co-op; this supplies one board's rules.
 *
 * - The number of passes through the stock is a lobby choice.
 * - There is no undo online: in a race everyone has the same deal, and taking
 *   back a turn of the stock would let a player see what is coming and retreat.
 * - A board is lost when the local rules say no removal is possible ever
 *   again. On Relaxed the stock can go round for ever, so a player may also
 *   give up, which ends their board as lost.
 * - The stock's faces, and the deal number they are shuffled from, never
 *   leave the host. That leaves a viewer unable to work out whether the board
 *   is stuck, so the view carries the result.
 */

export interface Board {
  game: Game
  gaveUp: boolean
}

export interface BoardView extends Board {
  result: 'won' | 'lost' | null
}

export type Action =
  { type: 'stock' } | { type: 'remove'; refs: Ref[] } | { type: 'give-up' }

const isRef = (value: unknown): value is Ref =>
  value === 'waste' ||
  (Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) < PYRAMID_SIZE)

export function parseAction(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.type === 'stock' || a.type === 'give-up') return { type: a.type }
  if (
    a.type === 'remove' &&
    Array.isArray(a.refs) &&
    (a.refs.length === 1 || a.refs.length === 2) &&
    a.refs.every(isRef)
  ) {
    return { type: 'remove', refs: [...(a.refs as Ref[])] }
  }
  return null
}

/** What every stock card looks like on the wire: no rank, no suit. */
export const HIDDEN: Card = { rank: 0, suit: 0 }

/** The passes choices, Standard first so it is the default. */
const PASS_CHOICES = [
  PASS_OPTIONS.find((o) => o.id === 'standard')!,
  ...PASS_OPTIONS.filter((o) => o.id !== 'standard'),
].map((o) => ({ id: o.id, label: `${o.label}: ${o.blurb}` }))

function finished(board: Board): 'won' | 'lost' | null {
  if (isWon(board.game)) return 'won'
  return board.gaveUp || isStuck(board.game) ? 'lost' : null
}

export const pyramidSolitaire = soloNetGame<Board, BoardView>({
  options: [{ id: 'passes', label: 'Passes', choices: PASS_CHOICES }],

  init: (rng, options) => {
    const passes = (
      PASS_OPTIONS.some((o) => o.id === options.passes)
        ? options.passes
        : 'standard'
    ) as Passes
    return { game: deal(randomDealNumber(rng), passes), gaveUp: false }
  },

  apply(board, raw) {
    const action = parseAction(raw)
    if (!action) return null
    if (action.type === 'give-up') return { ...board, gaveUp: true }
    const game =
      action.type === 'stock'
        ? turnStock(board.game)
        : remove(board.game, action.refs)
    return game === board.game ? null : { ...board, game }
  },

  progress: (board) => (PYRAMID_SIZE - pyramidLeft(board.game)) / PYRAMID_SIZE,

  finished,

  view: (board) => ({
    gaveUp: board.gaveUp,
    result: finished(board),
    game: {
      ...board.game,
      stock: board.game.stock.map(() => HIDDEN),
      dealNumber: null,
    },
  }),
})

/** What a click on a card does on the online screen. */
export interface Pick {
  selected: Ref | null
  message: string | null
  /** Cards to send to the host for removal, if the click completes a move. */
  remove?: Ref[]
}

/**
 * The local game's select-then-pair logic (see `clickCard` in `table.ts`),
 * for a board whose stock is hidden: that function checks whether the game is
 * over from the stock, which an online player never sees. The host checks
 * every removal again.
 */
export function pick(game: Game, selected: Ref | null, ref: Ref): Pick {
  const card = cardAt(game, ref)
  if (!card) return { selected, message: null }
  if (!isAvailable(game, ref)) {
    return {
      selected,
      message: `The ${shortName(card)} is covered — remove both cards on top of it first.`,
    }
  }
  if (card.rank === KING)
    return { selected: null, message: null, remove: [ref] }
  if (selected === null || cardAt(game, selected) === null) {
    return {
      selected: ref,
      message: `${shortName(card)} selected — pick a card that makes 13 with it (a ${RANK_LABELS[TARGET - card.rank - 1]}).`,
    }
  }
  if (selected === ref) return { selected: null, message: 'Selection cleared.' }
  const first = cardAt(game, selected)!
  if (canRemove(game, [selected, ref])) {
    return { selected: null, message: null, remove: [selected, ref] }
  }
  return {
    selected: ref,
    message: `${shortName(first)} and ${shortName(card)} make ${first.rank + card.rank}, not 13. ${shortName(card)} selected instead.`,
  }
}
