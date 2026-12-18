import { soloNetGame } from '../../lib/net/solo'
import { KING, SUITS, type Suit } from './cards'
import {
  autoMoves,
  CELL_OPTIONS,
  COLUMN_COUNT,
  cardsUp,
  dealColumns,
  isWon,
  MAX_DEAL,
  MIN_DEAL,
  move,
  newGame,
  type CellCount,
  type Game,
  type Source,
  type Target,
} from './game'

/**
 * FreeCell online, over the rules in `game.ts`. `soloNetGame` adds race and
 * co-op; this supplies one board's rules.
 *
 * - The number of free cells (four, three or two) is a lobby choice.
 * - The deal number comes from the shared seed, so every racer gets the same
 *   deal and it is shown on every table.
 * - Auto-move is always on: safe cards go up on the host straight after each
 *   move, the same for everyone, so a race isn't decided by a setting.
 * - There is no undo online, as in Solitaire's: in co-op it would take back a
 *   partner's move, and one rule for every solitaire keeps a race simple.
 * - Every card is dealt face up, so the view hides nothing: the whole board
 *   is the view.
 * - A deal can run into a dead end, so a player may give up, which ends their
 *   board as lost.
 */

export interface Board {
  game: Game
  /** The deal number, from 1 to 1,000,000. */
  deal: number
  gaveUp: boolean
}

export type Action =
  { type: 'move'; source: Source; target: Target } | { type: 'give-up' }

const isInt = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

const isSuit = (value: unknown): value is Suit => isInt(value, SUITS.length)

/** No column can be longer than the whole deck. */
const DECK = 52
const MAX_CELLS = 4

function parseSource(value: unknown): Source | null {
  if (!value || typeof value !== 'object') return null
  const s = value as Record<string, unknown>
  if (s.kind === 'cell' && isInt(s.cell, MAX_CELLS)) {
    return { kind: 'cell', cell: s.cell }
  }
  if (
    s.kind === 'column' &&
    isInt(s.column, COLUMN_COUNT) &&
    isInt(s.index, DECK)
  ) {
    return { kind: 'column', column: s.column, index: s.index }
  }
  return null
}

function parseTarget(value: unknown): Target | null {
  if (!value || typeof value !== 'object') return null
  const t = value as Record<string, unknown>
  if (t.kind === 'foundation' && isSuit(t.suit)) {
    return { kind: 'foundation', suit: t.suit }
  }
  if (t.kind === 'cell' && isInt(t.cell, MAX_CELLS)) {
    return { kind: 'cell', cell: t.cell }
  }
  if (t.kind === 'column' && isInt(t.column, COLUMN_COUNT)) {
    return { kind: 'column', column: t.column }
  }
  return null
}

export function parseAction(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.type === 'give-up') return { type: 'give-up' }
  if (a.type === 'move') {
    const source = parseSource(a.source)
    const target = parseTarget(a.target)
    return source && target ? { type: 'move', source, target } : null
  }
  return null
}

const cellCountOf = (id: string | undefined): CellCount =>
  CELL_OPTIONS.find((option) => String(option.count) === id)?.count ?? 4

export const freecell = soloNetGame<Board>({
  options: [
    {
      id: 'cells',
      label: 'Free cells',
      choices: CELL_OPTIONS.map((option) => ({
        id: String(option.count),
        label: option.label,
      })),
    },
  ],

  init: (rng, options) => {
    const deal = MIN_DEAL + Math.floor(rng() * MAX_DEAL)
    const fresh = newGame(dealColumns(deal), cellCountOf(options.cells))
    return { game: autoMoves(fresh).game, deal, gaveUp: false }
  },

  apply(board, raw) {
    const action = parseAction(raw)
    if (!action) return null
    if (action.type === 'give-up') return { ...board, gaveUp: true }
    const { source, target } = action
    const cells = board.game.cells.length
    if (source.kind === 'cell' && source.cell >= cells) return null
    if (target.kind === 'cell' && target.cell >= cells) return null
    const outcome = move(board.game, source, target)
    if (!outcome.ok) return null
    const game = isWon(outcome.game)
      ? outcome.game
      : autoMoves(outcome.game).game
    return { ...board, game }
  },

  progress: (board) => cardsUp(board.game) / (KING * SUITS.length),

  finished: (board) =>
    isWon(board.game) ? 'won' : board.gaveUp ? 'lost' : null,
})
