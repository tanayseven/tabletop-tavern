import { soloNetGame } from '../../lib/net/solo'
import type { Card, SuitCount } from './cards'
import {
  COLUMN_COUNT,
  deal,
  dealRow,
  isWon,
  move,
  RUNS_TO_WIN,
  SUIT_OPTIONS,
  type Game,
} from './game'

/**
 * Spider online, over the rules in `game.ts`. `soloNetGame` adds race and
 * co-op; this supplies one board's rules.
 *
 * - The number of suits is a lobby choice, as it is the local difficulty.
 * - There is no undo online: in a race everyone has the same deal, and taking
 *   back a move that turned a card over would let a player peek and retreat.
 * - Spider has no losing position of its own, and a deal can be hopeless, so
 *   a player may give up, which ends their board as lost.
 */

export interface Board {
  game: Game
  gaveUp: boolean
}

export type Action =
  | { type: 'deal' }
  | { type: 'move'; from: number; index: number; to: number }
  | { type: 'give-up' }

const isInt = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

/** Longer than any column can get: 104 cards in all. */
const MAX_COLUMN = 104

export function parseAction(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.type === 'deal' || a.type === 'give-up') return { type: a.type }
  if (
    a.type === 'move' &&
    isInt(a.from, COLUMN_COUNT) &&
    isInt(a.index, MAX_COLUMN) &&
    isInt(a.to, COLUMN_COUNT)
  ) {
    return { type: 'move', from: a.from, index: a.index, to: a.to }
  }
  return null
}

/** Cards that start out hidden: 44 face down in the columns, 50 in the stock. */
const HIDDEN_AT_DEAL = 104 - COLUMN_COUNT

const hiddenCount = (game: Game) =>
  game.stock.length +
  game.tableau.reduce(
    (sum, column) => sum + column.filter((card) => !card.faceUp).length,
    0,
  )

/**
 * Half for runs completed and half for cards brought into view. Both reach
 * their end only at the win, since every card has left the table by then.
 */
export function progress(game: Game): number {
  const runs = Math.min(game.completed.length, RUNS_TO_WIN) / RUNS_TO_WIN
  const seen = 1 - Math.min(hiddenCount(game), HIDDEN_AT_DEAL) / HIDDEN_AT_DEAL
  return (runs + seen) / 2
}

/**
 * A face-down card on the wire: no rank, no suit, and an id of its place
 * rather than its own, since a card's id is its place in the unshuffled deck.
 */
const hidden = (id: number): Card => ({ id, rank: 0, suit: 0, faceUp: false })

const SUIT_COUNTS: Record<string, SuitCount> = { '1': 1, '2': 2, '4': 4 }

export const spider = soloNetGame<Board>({
  options: [
    {
      id: 'suits',
      label: 'Suits',
      choices: SUIT_OPTIONS.map((option) => ({
        id: String(option.suits),
        label: option.label,
      })),
    },
  ],

  init: (rng, options) => ({
    game: deal(SUIT_COUNTS[options.suits] ?? 1, rng),
    gaveUp: false,
  }),

  apply(board, raw) {
    const action = parseAction(raw)
    if (!action) return null
    if (action.type === 'give-up') return { ...board, gaveUp: true }
    const outcome =
      action.type === 'deal'
        ? dealRow(board.game)
        : move(board.game, action.from, action.index, action.to)
    return outcome.ok ? { ...board, game: outcome.game } : null
  },

  progress: (board) => progress(board.game),

  finished: (board) =>
    isWon(board.game) ? 'won' : board.gaveUp ? 'lost' : null,

  view: (board) => ({
    gaveUp: board.gaveUp,
    game: {
      ...board.game,
      stock: board.game.stock.map((_, k) => hidden(-1 - k)),
      tableau: board.game.tableau.map((column, c) =>
        column.map((card, i) =>
          card.faceUp ? card : hidden(-1000 - c * MAX_COLUMN - i),
        ),
      ),
    },
  }),
})
