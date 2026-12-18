import { soloNetGame } from '../../lib/net/solo'
import {
  DIFFICULTIES,
  type Code,
  type Preset,
  type PuzzleDifficulty,
} from './code'
import {
  isOver,
  newGame,
  press,
  status,
  submit,
  type Game,
  type Row,
  type Slot,
} from './game'

/**
 * Code Breaker online, through `soloNetGame`: race to crack the same code, or
 * crack one together. The row being entered stays on each player's own
 * device; only a whole guess is sent, and the host scores it.
 */

/** What a player sees of a board: everything but the code, until it's over. */
export interface BoardView {
  difficulty: PuzzleDifficulty
  preset: Preset
  rows: readonly Row[]
  /** The secret, or null while the board is still being played. */
  code: Code | null
}

export type Action = { type: 'guess'; guess: number[] }

function parse(game: Game, action: unknown): number[] | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type !== 'guess' || !Array.isArray(a.guess)) return null
  const guess = a.guess as unknown[]
  if (guess.length !== game.preset.pegs) return null
  // Any colour of the preset, repeats included: a guess may repeat on every
  // preset, as at one device.
  const ok = guess.every(
    (c) =>
      typeof c === 'number' &&
      Number.isInteger(c) &&
      c >= 1 &&
      c <= game.preset.colours,
  )
  return ok ? (guess as number[]) : null
}

const isDifficulty = (id: string | undefined): id is PuzzleDifficulty =>
  DIFFICULTIES.some((level) => level.id === id)

/** The board a player's screen draws, with the code row filled only when over. */
export function boardGame(view: BoardView, current: Game['current']): Game {
  return {
    difficulty: view.difficulty,
    preset: view.preset,
    // While hidden the board never shows the code, so any colours do.
    code: view.code ?? Array<number>(view.preset.pegs).fill(1),
    rows: view.rows,
    current,
  }
}

export const codeBreaker = soloNetGame<Game, BoardView>({
  options: [
    {
      id: 'difficulty',
      label: 'Difficulty',
      choices: DIFFICULTIES.map((level) => ({
        id: level.id,
        label: `${level.label}: ${level.blurb}`,
      })),
    },
  ],

  init(rng, options) {
    const level = isDifficulty(options.difficulty) ? options.difficulty : 'easy'
    return newGame(level, rng)
  },

  apply(game, action) {
    const guess = parse(game, action)
    if (!guess || isOver(game)) return null
    let entered: Game = {
      ...game,
      current: Array<Slot>(game.preset.pegs).fill(null),
    }
    for (const colour of guess) entered = press(entered, colour)
    const next = submit(entered)
    return next === entered ? null : next
  },

  /** The most pegs in the right place in any one guess so far. */
  progress(game) {
    const best = Math.max(0, ...game.rows.map((row) => row.feedback.right))
    return best / game.preset.pegs
  },

  finished(game) {
    const result = status(game).kind
    return result === 'playing' ? null : result
  },

  view(game) {
    return {
      difficulty: game.difficulty,
      preset: game.preset,
      rows: game.rows,
      code: isOver(game) ? game.code : null,
    }
  },
})
