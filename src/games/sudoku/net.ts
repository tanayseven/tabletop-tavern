import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame, type SoloRules } from '../../lib/net/solo'
import { enter, erase, isSolved, newGame, type Game } from './game'
import {
  CELLS,
  DIFFICULTIES,
  generate,
  type Digit,
  type Grid,
  type PuzzleDifficulty,
} from './puzzle'

/**
 * Sudoku online, through `soloNetGame`: race (everyone gets the same puzzle)
 * or co-op (one shared grid). The host keeps the solution beside each board
 * to measure progress; players only ever see the board itself.
 */

export interface Board {
  game: Game
  /** Host-only: stripped by `view`. */
  solution: Grid
}

export type Action =
  | { type: 'enter'; cell: number; digit: Digit }
  | { type: 'erase'; cell: number }

const isCell = (cell: unknown): cell is number =>
  Number.isInteger(cell) && (cell as number) >= 0 && (cell as number) < CELLS

const isDigit = (digit: unknown): digit is Digit =>
  Number.isInteger(digit) && (digit as number) >= 1 && (digit as number) <= 9

export function parseAction(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'enter' && isCell(a.cell) && isDigit(a.digit)) {
    return { type: 'enter', cell: a.cell, digit: a.digit }
  }
  if (a.type === 'erase' && isCell(a.cell)) {
    return { type: 'erase', cell: a.cell }
  }
  return null
}

export const DIFFICULTY_OPTION: GameOption = {
  id: 'difficulty',
  label: 'Difficulty',
  choices: DIFFICULTIES.map(({ id, label }) => ({ id, label })),
}

function difficultyOf(id: string | undefined): PuzzleDifficulty {
  return DIFFICULTIES.find((d) => d.id === id)?.id ?? 'easy'
}

export const rules: SoloRules<Board, Game> = {
  options: [DIFFICULTY_OPTION],

  init(rng, options) {
    const puzzle = generate(difficultyOf(options.difficulty), rng)
    return { game: newGame(puzzle), solution: puzzle.solution }
  },

  apply(board, raw) {
    const action = parseAction(raw)
    if (!action) return null
    const game =
      action.type === 'enter'
        ? enter(board.game, action.cell, action.digit)
        : erase(board.game, action.cell)
    // The rules hand back the same game for a given, a solved board or an
    // entry that changes nothing.
    return game === board.game ? null : { ...board, game }
  },

  /** Cells holding the right digit, over the cells there were to fill. */
  progress({ game, solution }) {
    let toFill = 0
    let right = 0
    for (let i = 0; i < CELLS; i++) {
      if (game.givens[i] !== null) continue
      toFill++
      if (game.entries[i] === solution[i]) right++
    }
    return toFill === 0 ? 1 : right / toFill
  },

  finished: ({ game }) => (isSolved(game) ? 'won' : null),

  view: ({ game }) => game,
}

export const sudoku = soloNetGame(rules)
