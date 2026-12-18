import { soloNetGame } from '../../lib/net/solo'
import type { DealType } from './deal'
import {
  canShuffle,
  canUndo,
  clickTile,
  newGame,
  phase,
  shuffle,
  tilesLeft,
  undo,
  type Game,
} from './game'
import { geometryOf, LAYOUTS, type LayoutId } from './layout'

/**
 * Mahjong Solitaire online, over the rules in `game.ts`. `soloNetGame` adds
 * race and co-op; this supplies one board's rules.
 *
 * - The layout and the deal type (Winnable or Random) are lobby choices.
 * - Selection and hints stay on each player's device. Only whole moves reach
 *   the host: a matched pair, a shuffle, an undo or giving up.
 * - Undo is allowed: every tile is face up, so taking a pair back reveals
 *   nothing, and undoing a shuffle doesn't give the shuffle back. In co-op it
 *   takes back the shared board's last move, whoever made it.
 * - A board with no free pair and no shuffle left is over and counts as lost,
 *   as the local game says "Game over". Online it stays over: undo can't
 *   reopen it, so a race always ends.
 * - A board can also be given up, which ends it as lost.
 */

export interface Board {
  game: Game
  gaveUp: boolean
}

export type Action =
  | { type: 'pair'; a: number; b: number }
  | { type: 'shuffle' }
  | { type: 'undo' }
  | { type: 'give-up' }

const DEAL_TYPES: readonly { id: DealType; label: string }[] = [
  { id: 'winnable', label: 'Winnable' },
  { id: 'random', label: 'Random' },
]

const isPlace = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0

export function parseAction(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.type === 'shuffle' || a.type === 'undo' || a.type === 'give-up') {
    return { type: a.type }
  }
  if (a.type === 'pair' && isPlace(a.a) && isPlace(a.b) && a.a !== a.b) {
    return { type: 'pair', a: a.a, b: a.b }
  }
  return null
}

/** Takes the pair at `a` and `b` off, or returns null if that isn't a move. */
export function takePair(game: Game, a: number, b: number): Game | null {
  const size = geometryOf(game.layout).size
  if (a >= size || b >= size) return null
  const picked = clickTile({ ...game, selected: null }, a)
  if (picked.selected !== a) return null
  const next = clickTile(picked, b)
  return tilesLeft(next) === tilesLeft(game) - 2 ? next : null
}

const layoutIds = LAYOUTS.map((layout) => layout.id)

export const mahjongSolitaire = soloNetGame<Board>({
  options: [
    {
      id: 'layout',
      label: 'Layout',
      choices: LAYOUTS.map((layout) => ({
        id: layout.id,
        label: `${layout.name} (${geometryOf(layout.id).size} tiles)`,
      })),
    },
    { id: 'deal', label: 'Deal', choices: DEAL_TYPES },
  ],

  init(rng, options) {
    const layout = (
      layoutIds.includes(options.layout as LayoutId) ? options.layout : 'teacup'
    ) as LayoutId
    const deal: DealType = options.deal === 'random' ? 'random' : 'winnable'
    return { game: newGame(layout, deal, rng), gaveUp: false }
  },

  apply(board, raw, rng) {
    const action = parseAction(raw)
    if (!action) return null
    const { game } = board
    switch (action.type) {
      case 'give-up':
        return { ...board, gaveUp: true }
      case 'shuffle':
        return canShuffle(game) ? { ...board, game: shuffle(game, rng) } : null
      case 'undo':
        return canUndo(game) ? { ...board, game: undo(game) } : null
      case 'pair': {
        const next = takePair(game, action.a, action.b)
        return next ? { ...board, game: next } : null
      }
    }
  },

  progress(board) {
    const size = geometryOf(board.game.layout).size
    return (size - tilesLeft(board.game)) / size
  },

  finished(board) {
    const result = phase(board.game)
    if (result === 'won') return 'won'
    return result === 'over' || board.gaveUp ? 'lost' : null
  },
})
