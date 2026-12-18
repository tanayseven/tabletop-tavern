import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame, type SoloRules } from '../../lib/net/solo'
import { enter, erase, isSolved, newGame, type Game } from './game'
import { SHAPE, type Grid } from './grid'
import { DIFFICULTIES, generatePuzzle, type PuzzleDifficulty } from './puzzle'

/**
 * Mini Sudoku online, through `soloNetGame`: race (everyone gets the same
 * puzzle) or co-op (one shared grid). The host keeps the solution beside each
 * board, only to measure progress; the game itself never checks an entry
 * against it, and players only ever see the grid.
 */

export interface Board {
  game: Game
  /** Host-only: stripped by `view`. */
  solution: readonly number[]
}

/**
 * What a player sees of a board: the givens and what is on the grid now. The
 * grid's geometry is the same for everyone, so it stays out of the view and
 * the screen puts it back (see `gameOfView`).
 */
export interface MiniView {
  givens: Grid
  cells: Grid
}

export type Action =
  | { type: 'enter'; cell: number; digit: number }
  | { type: 'erase'; cell: number }

const isCell = (cell: unknown): cell is number =>
  Number.isInteger(cell) &&
  (cell as number) >= 0 &&
  (cell as number) < SHAPE.cellCount

const isDigit = (digit: unknown): digit is number =>
  Number.isInteger(digit) &&
  (digit as number) >= 1 &&
  (digit as number) <= SHAPE.size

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

/** The full game back from a view, for the shared board and status line. */
export function gameOfView(view: MiniView): Game {
  return { givens: view.givens, cells: view.cells, shape: SHAPE }
}

export const rules: SoloRules<Board, MiniView> = {
  options: [DIFFICULTY_OPTION],

  init(rng, options) {
    const puzzle = generatePuzzle(difficultyOf(options.difficulty), rng)
    return { game: newGame(puzzle.givens), solution: puzzle.solution }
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
    game.givens.forEach((given, i) => {
      if (given !== null) return
      toFill++
      if (game.cells[i] === solution[i]) right++
    })
    return toFill === 0 ? 1 : right / toFill
  },

  finished: ({ game }) => (isSolved(game) ? 'won' : null),

  view: ({ game }) => ({ givens: [...game.givens], cells: [...game.cells] }),
}

export const miniSudoku = soloNetGame(rules)
