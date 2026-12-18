import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame, type SoloRules } from '../../lib/net/solo'
import { enter, erase, isSolved, newGame, type Game } from './game'
import {
  DIFFICULTIES,
  generate,
  type Digit,
  type PuzzleDifficulty,
  type Value,
} from './puzzle'

/**
 * Kakuro online, through `soloNetGame`: race (everyone gets the same puzzle)
 * or co-op (one shared board). The host keeps the solution beside each board
 * to measure progress; players only ever see the board itself, which the
 * local game never checks against the answer either.
 */

export interface Board {
  game: Game
  /** Host-only: stripped by `view`. */
  solution: readonly Value[]
}

export type Action =
  | { type: 'enter'; square: number; digit: Digit }
  | { type: 'erase'; square: number }

/** A whole number; whether it is on the board is the rules' call. */
const isSquare = (square: unknown): square is number =>
  Number.isInteger(square) && (square as number) >= 0

const isDigit = (digit: unknown): digit is Digit =>
  Number.isInteger(digit) && (digit as number) >= 1 && (digit as number) <= 9

export function parseAction(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'enter' && isSquare(a.square) && isDigit(a.digit)) {
    return { type: 'enter', square: a.square, digit: a.digit }
  }
  if (a.type === 'erase' && isSquare(a.square)) {
    return { type: 'erase', square: a.square }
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
    // Off the board counts as dark: the rules leave dark squares alone.
    const game =
      action.type === 'enter'
        ? enter(board.game, action.square, action.digit)
        : erase(board.game, action.square)
    // The rules hand back the same game for a dark square, a solved board or
    // an entry that changes nothing.
    return game === board.game ? null : { ...board, game }
  },

  /** White squares holding the solution's digit, over all white squares. */
  progress({ game, solution }) {
    let whites = 0
    let right = 0
    game.board.white.forEach((white, i) => {
      if (!white) return
      whites++
      if (game.entries[i] === solution[i]) right++
    })
    return whites === 0 ? 1 : right / whites
  },

  finished: ({ game }) => (isSolved(game) ? 'won' : null),

  view: ({ game }) => game,
}

export const kakuro = soloNetGame(rules)
