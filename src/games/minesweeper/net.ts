import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame, type SoloRules } from '../../lib/net/solo'
import {
  cellCount,
  chord,
  LEVELS,
  levelOf,
  newGame,
  reveal,
  toggleFlag,
  viewOf,
  type CellView,
  type Game,
  type Level,
  type Status,
} from './game'

/**
 * Minesweeper online, through `soloNetGame`: race (a board each) or co-op
 * (one shared board).
 *
 * The mines are placed on a board's first reveal, from the random stream the
 * host keeps for that board. Every racer's stream starts from the same seed,
 * so racers who make the same moves meet the same minefield; racers who open
 * different first cells get different ones. The host keeps the whole board;
 * players only ever see what the local screen would show, cell by cell.
 */

export type Action =
  | { type: 'reveal'; cell: number }
  | { type: 'flag'; cell: number }
  | { type: 'chord'; cell: number }

/** What a player sees of a board: no mine or number that isn't showing. */
export interface BoardView {
  width: number
  height: number
  mines: number
  status: Status
  cells: CellView[]
}

const TYPES = new Set(['reveal', 'flag', 'chord'])

export function parseAction(action: unknown, cells: number): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (typeof a.type !== 'string' || !TYPES.has(a.type)) return null
  const cell = a.cell
  if (typeof cell !== 'number' || !Number.isInteger(cell)) return null
  if (cell < 0 || cell >= cells) return null
  return { type: a.type as Action['type'], cell }
}

export const LEVEL_OPTION: GameOption = {
  id: 'level',
  label: 'Level',
  choices: LEVELS.map(({ id, label, blurb }) => ({
    id,
    label: `${label}: ${blurb}`,
  })),
}

function levelId(id: string | undefined): Level {
  return LEVELS.find((level) => level.id === id)?.id ?? LEVELS[0].id
}

/** Safe cells opened, whether or not the board has since been lost. */
function safeRevealed(game: Game): number {
  let count = 0
  for (let i = 0; i < game.revealed.length; i++) {
    if (game.revealed[i] && !game.mine[i]) count++
  }
  return count
}

export function boardView(game: Game): BoardView {
  return {
    width: game.width,
    height: game.height,
    mines: game.mines,
    status: game.status,
    cells: Array.from({ length: cellCount(game) }, (_, i) => viewOf(game, i)),
  }
}

export const rules: SoloRules<Game, BoardView> = {
  options: [LEVEL_OPTION],

  init(_rng, options) {
    return newGame(levelOf(levelId(options.level)))
  },

  apply(game, raw, rng) {
    const action = parseAction(raw, cellCount(game))
    if (!action) return null
    const next =
      action.type === 'reveal'
        ? reveal(game, action.cell, rng)
        : action.type === 'flag'
          ? toggleFlag(game, action.cell)
          : chord(game, action.cell)
    // The rules hand back the same game for anything that changes nothing:
    // a flagged or revealed cell, a chord without the right flags, a game over.
    return next === game ? null : next
  },

  progress(game) {
    if (game.status === 'won') return 1
    return safeRevealed(game) / (cellCount(game) - game.mines)
  },

  finished: ({ status }) =>
    status === 'won' || status === 'lost' ? status : null,

  view: boardView,
}

export const minesweeper = soloNetGame(rules)
