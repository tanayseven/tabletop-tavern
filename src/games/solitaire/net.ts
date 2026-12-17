import { soloNetGame } from '../../lib/net/solo'
import { KING, SUITS, type Card, type Suit } from './cards'
import {
  COLUMN_COUNT,
  deal,
  finishStep,
  isWon,
  move,
  readyToFinish,
  turnStock,
  type Game,
  type Source,
  type Target,
} from './game'

/**
 * Klondike online, over the rules in `game.ts`. `soloNetGame` adds race and
 * co-op; this supplies one board's rules.
 *
 * - The draw (one or three) is a lobby choice.
 * - There is no undo online: in a race everyone has the same deal, and taking
 *   back a move that turned a card over would let a player peek and retreat.
 * - The automatic finish happens at once on the host: as soon as every card
 *   is face up and the stock is empty, the board plays itself out and is won.
 * - Klondike can stall with the stock going round for ever, so a player may
 *   give up, which ends their board as lost.
 */

export interface Board {
  game: Game
  gaveUp: boolean
}

export type Action =
  | { type: 'stock' }
  | { type: 'move'; source: Source; target: Target }
  | { type: 'give-up' }

const isInt = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

const isSuit = (value: unknown): value is Suit => isInt(value, SUITS.length)

function parseSource(value: unknown): Source | null {
  if (!value || typeof value !== 'object') return null
  const s = value as Record<string, unknown>
  if (s.kind === 'waste') return { kind: 'waste' }
  if (s.kind === 'foundation' && isSuit(s.suit)) {
    return { kind: 'foundation', suit: s.suit }
  }
  // 19 is the longest a column can be: six face-down cards and King to Ace.
  if (
    s.kind === 'tableau' &&
    isInt(s.column, COLUMN_COUNT) &&
    isInt(s.index, 19)
  ) {
    return { kind: 'tableau', column: s.column, index: s.index }
  }
  return null
}

function parseTarget(value: unknown): Target | null {
  if (!value || typeof value !== 'object') return null
  const t = value as Record<string, unknown>
  if (t.kind === 'foundation' && isSuit(t.suit)) {
    return { kind: 'foundation', suit: t.suit }
  }
  if (t.kind === 'tableau' && isInt(t.column, COLUMN_COUNT)) {
    return { kind: 'tableau', column: t.column }
  }
  return null
}

export function parseAction(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.type === 'stock' || a.type === 'give-up') return { type: a.type }
  if (a.type === 'move') {
    const source = parseSource(a.source)
    const target = parseTarget(a.target)
    return source && target ? { type: 'move', source, target } : null
  }
  return null
}

/** Plays out the automatic finish, which can only end in a win. */
function settle(game: Game): Game {
  let current = game
  while (readyToFinish(current)) {
    const next = finishStep(current)
    if (next === current) break
    current = next
  }
  return current
}

/** What every face-down card looks like on the wire: no rank, no suit. */
export const HIDDEN: Card = { rank: 0, suit: 0, faceUp: false }

const hide = (cards: readonly Card[]) =>
  cards.map((card) => (card.faceUp ? card : HIDDEN))

export const solitaire = soloNetGame<Board>({
  options: [
    {
      id: 'draw',
      label: 'Draw',
      choices: [
        { id: '1', label: 'Draw One' },
        { id: '3', label: 'Draw Three' },
      ],
    },
  ],

  init: (rng, options) => ({
    game: deal(options.draw === '3' ? 3 : 1, rng),
    gaveUp: false,
  }),

  apply(board, raw) {
    const action = parseAction(raw)
    if (!action) return null
    if (action.type === 'give-up') return { ...board, gaveUp: true }
    if (action.type === 'stock') {
      const game = turnStock(board.game)
      return game === board.game ? null : { ...board, game }
    }
    const outcome = move(board.game, action.source, action.target)
    return outcome.ok ? { ...board, game: settle(outcome.game) } : null
  },

  progress: (board) =>
    board.game.foundations.reduce((sum, pile) => sum + pile.length, 0) /
    (KING * SUITS.length),

  finished: (board) =>
    isWon(board.game) ? 'won' : board.gaveUp ? 'lost' : null,

  view: (board) => ({
    gaveUp: board.gaveUp,
    game: {
      ...board.game,
      stock: hide(board.game.stock),
      tableau: board.game.tableau.map(hide),
    },
  }),
})
