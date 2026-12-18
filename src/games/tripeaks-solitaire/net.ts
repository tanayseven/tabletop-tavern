import { soloNetGame } from '../../lib/net/solo'
import type { Card } from './cards'
import {
  CONNECT_OPTIONS,
  dealGame,
  isFaceUp,
  MAX_DEAL,
  play,
  TABLEAU_SIZE,
  turnStock,
  type Game,
} from './game'

/**
 * TriPeaks online, over the rules in `game.ts`. `soloNetGame` adds race and
 * co-op; this supplies one board's rules.
 *
 * - Whether King and Ace connect is a lobby choice, as it is locally.
 * - The deal is drawn from the room's random stream, so every racer gets the
 *   same one. Its number is never sent: anyone can deal a number locally, so
 *   knowing it would show every face-down card.
 * - There is no undo, online or local.
 * - No give-up: a board always ends, won when the peaks are cleared or lost
 *   once the stock is empty with nothing to play, exactly as the local rules
 *   say.
 */

export type Action = { type: 'play'; place: number } | { type: 'turn' }

export function parseAction(value: unknown): Action | null {
  if (!value || typeof value !== 'object') return null
  const a = value as Record<string, unknown>
  if (a.type === 'turn') return { type: 'turn' }
  if (
    a.type === 'play' &&
    Number.isInteger(a.place) &&
    (a.place as number) >= 0 &&
    (a.place as number) < TABLEAU_SIZE
  ) {
    return { type: 'play', place: a.place as number }
  }
  return null
}

/** What every face-down card looks like on the wire: no rank, no suit. */
export const HIDDEN: Card = { rank: 0, suit: 0 }

export const tripeaks = soloNetGame<Game>({
  options: [
    {
      id: 'connect',
      label: 'King and Ace',
      choices: CONNECT_OPTIONS.map((option) => ({
        id: option.connect ? 'yes' : 'no',
        label: option.label,
      })),
    },
  ],

  init: (rng, options) =>
    dealGame(1 + Math.floor(rng() * MAX_DEAL), options.connect !== 'no'),

  apply(game, raw) {
    const action = parseAction(raw)
    if (!action) return null
    const outcome =
      action.type === 'turn' ? turnStock(game) : play(game, action.place)
    return outcome.kind === 'refused' ? null : outcome.game
  },

  progress: (game) =>
    game.tableau.filter((card) => card === null).length / TABLEAU_SIZE,

  finished: (game) => (game.result === 'playing' ? null : game.result),

  // Played cards stay null and covered ones become backs, so the table keeps
  // its shape; the stock keeps only its size.
  view: (game) => ({
    ...game,
    deal: 0,
    tableau: game.tableau.map((card, place) =>
      card && !isFaceUp(game, place) ? HIDDEN : card,
    ),
    stock: game.stock.map(() => HIDDEN),
  }),
})
