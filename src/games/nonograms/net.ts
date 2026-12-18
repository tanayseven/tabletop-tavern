import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame, type SoloRules } from '../../lib/net/solo'
import {
  isSolved,
  mark,
  newGame,
  type Action,
  type Game,
  type Mark,
} from './game'
import {
  DIFFICULTIES,
  generate,
  type Clue,
  type PuzzleDifficulty,
} from './puzzle'

/**
 * Nonograms online, through `soloNetGame`: race (everyone gets the same
 * puzzle) or co-op (one shared grid). The host keeps the whole puzzle, hidden
 * picture included; players are sent the clues and the marks only.
 *
 * Crosses travel like shades: they are part of the board, so in co-op one
 * player's crosses help the others. Which cell is selected and which tool is
 * chosen stay on each player's own screen.
 */

/** The host's board is the local game itself. */
export type Board = Game

/** What a player sees of a board: clues and marks, never the picture. */
export interface BoardView {
  size: number
  rows: Clue[]
  columns: Clue[]
  marks: Mark[]
}

export interface MarkAction {
  type: 'mark'
  cell: number
  action: Action
}

const ACTIONS: readonly string[] = ['shade', 'cross', 'clear']

export function parseAction(raw: unknown, size: number): MarkAction | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, unknown>
  if (a.type !== 'mark') return null
  const { cell, action } = a
  if (!Number.isInteger(cell)) return null
  if ((cell as number) < 0 || (cell as number) >= size * size) return null
  if (typeof action !== 'string' || !ACTIONS.includes(action)) return null
  return { type: 'mark', cell: cell as number, action: action as Action }
}

/**
 * A view as a game the rules in `game.ts` can read. They never look at the
 * solution (clues are checked against the marks alone), so an empty one is
 * enough for line states, the status text, the solved check and labels.
 */
export function gameOf(view: BoardView): Game {
  const { size, rows, columns, marks } = view
  return { puzzle: { size, rows, columns, solution: [] }, marks }
}

export const DIFFICULTY_OPTION: GameOption = {
  id: 'difficulty',
  label: 'Difficulty',
  choices: DIFFICULTIES.map(({ id, label }) => ({ id, label })),
}

function difficultyOf(id: string | undefined): PuzzleDifficulty {
  return DIFFICULTIES.find((d) => d.id === id)?.id ?? 'easy'
}

export const rules: SoloRules<Board, BoardView> = {
  options: [DIFFICULTY_OPTION],

  init(rng, options) {
    return newGame(generate(difficultyOf(options.difficulty), rng))
  },

  apply(board, raw) {
    const parsed = parseAction(raw, board.puzzle.size)
    if (!parsed) return null
    const next = mark(board, parsed.cell, parsed.action)
    // The rules hand back the same game for a solved board or a mark that
    // changes nothing (clearing a blank cell).
    return next === board ? null : next
  },

  /**
   * Shaded cells the picture has, less shaded cells it doesn't, over the
   * cells the picture shades -- so shading everything scores nothing, and a
   * cross, being a note, never counts either way.
   */
  progress({ puzzle, marks }) {
    if (isSolved({ puzzle, marks })) return 1
    let target = 0
    let score = 0
    puzzle.solution.forEach((shaded, i) => {
      if (shaded) target++
      if (marks[i] !== 'shaded') return
      score += shaded ? 1 : -1
    })
    return target === 0 ? 0 : Math.max(0, score) / target
  },

  finished: (board) => (isSolved(board) ? 'won' : null),

  view: ({ puzzle, marks }) => ({
    size: puzzle.size,
    rows: puzzle.rows.map((clue) => [...clue]),
    columns: puzzle.columns.map((clue) => [...clue]),
    marks: [...marks],
  }),
}

export const nonograms = soloNetGame(rules)
