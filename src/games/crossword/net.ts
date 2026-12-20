import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame } from '../../lib/net/solo'
import { isSolved, newGame, type Game } from './game'
import { analyse, DIFFICULTIES, isWhite, type Level, type Puzzle } from './grid'
import { puzzlesFor } from './library'
import { shuffle } from '../shared/random'

/**
 * Crossword online, through `soloNetGame`: race (everyone gets the same
 * puzzle) or co-op (one grid, everyone filling it in).
 *
 * The host holds the letters in each square; where each player is typing
 * (the selected square and direction) stays on their own device, and only a
 * letter put in or taken out of a square is sent.
 */

export type Action = { type: 'set'; cell: number; letter: string }

/** The board on the host: the puzzle and the letters in it. */
export interface Board {
  puzzle: Puzzle
  entries: readonly string[]
}

/**
 * What a player sees: the grid's shape, numbers and clues, but no answers.
 * Every white square's solution letter is `HIDDEN` and every answer's word is
 * empty until the board is solved. `solved` is told outright, since the
 * player can no longer check the letters themselves.
 */
export interface BoardView extends Board {
  solved: boolean
}

/** Stands in for a white square's letter in a view; never a real entry. */
export const HIDDEN = '?'

export const OPTIONS: readonly GameOption[] = [
  {
    id: 'difficulty',
    label: 'Difficulty',
    choices: DIFFICULTIES.map((d) => ({
      id: d.id,
      label: `${d.label}: ${d.blurb}`,
    })),
  },
]

const asGame = (board: Board): Game => ({
  ...newGame(board.puzzle),
  entries: board.entries,
})

function parse(raw: unknown, puzzle: Puzzle): Action | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, unknown>
  if (a.type !== 'set' || !Number.isInteger(a.cell)) return null
  const cell = a.cell as number
  if (cell < 0 || cell >= puzzle.solution.length || !isWhite(puzzle, cell)) {
    return null
  }
  if (typeof a.letter !== 'string' || !/^[a-z]?$/i.test(a.letter)) return null
  return { type: 'set', cell, letter: a.letter.toUpperCase() }
}

export function hideAnswers(board: Board): BoardView {
  const solved = isSolved(asGame(board))
  if (solved) return { ...board, solved }
  const { puzzle } = board
  return {
    entries: board.entries,
    solved,
    puzzle: {
      ...puzzle,
      solution: puzzle.solution.map((letter) =>
        letter === null ? null : HIDDEN,
      ),
      answers: puzzle.answers.map((answer) => ({ ...answer, word: '' })),
    },
  }
}

export const crossword = soloNetGame<Board, BoardView>({
  options: OPTIONS,

  init(rng, options) {
    const level: Level =
      DIFFICULTIES.find((d) => d.id === options.difficulty)?.id ?? 'easy'
    const [spec] = shuffle(puzzlesFor(level), rng)
    const puzzle = analyse(spec)
    return { puzzle, entries: puzzle.solution.map(() => '') }
  },

  apply(board, raw) {
    const action = parse(raw, board.puzzle)
    if (!action || board.entries[action.cell] === action.letter) return null
    const entries = [...board.entries]
    entries[action.cell] = action.letter
    return { ...board, entries }
  },

  // Filled squares, not right ones: the local game never says which letters
  // are wrong, and a bar that rose only for right letters would. Short of
  // solved, a full grid stops just under the end.
  progress(board) {
    if (isSolved(asGame(board))) return 1
    const white = board.puzzle.solution.filter((l) => l !== null).length
    const filled = board.entries.filter((l) => l !== '').length
    return Math.min(filled / white, 0.99)
  },

  // Nothing to lose: the puzzle ends when every letter is right.
  finished: (board) => (isSolved(asGame(board)) ? 'won' : null),

  view: hideAnswers,
})
