import { soloNetGame } from '../../lib/net/solo'
import {
  newGame,
  pickAnswer,
  RULES,
  status,
  submit,
  WORD_LENGTH,
  type Game,
  type Guess,
  type Rules,
} from './game'

/**
 * Five-Letter Word Guess online, in race or co-op (see src/lib/net/solo.ts).
 *
 * The host's board is a plain local game whose row being typed is always
 * empty: typing happens on each player's own screen, and only a whole guess
 * is sent. The answer stays on the host until a board is over.
 */

export type Action = { type: 'guess'; word: string }

/** What a player sees of a board: everything but the answer, until it's over. */
export interface BoardView {
  rules: Rules
  guesses: readonly Guess[]
  /** The answer, once this board is won or lost; null before then. */
  answer: string | null
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type !== 'guess' || typeof a.word !== 'string') return null
  if (!new RegExp(`^[a-z]{${WORD_LENGTH}}$`).test(a.word)) return null
  return { type: 'guess', word: a.word }
}

/**
 * A local game standing in for a viewed board, with the player's own typing
 * and refusal. Without the answer it can't mark a guess, but it can say why
 * one would be refused, and draw everything else.
 */
export function gameFromView(
  view: BoardView,
  typed = '',
  refusal: string | null = null,
): Game {
  return {
    answer: view.answer ?? '',
    rules: view.rules,
    guesses: view.guesses,
    typed,
    refusal,
  }
}

/** Why `word` would be refused on this board, or null if it may be played. */
export function refusalFor(view: BoardView, word: string): string | null {
  return submit(gameFromView(view, word)).refusal
}

export const wordGuess = soloNetGame<Game, BoardView>({
  options: [
    {
      id: 'rules',
      label: 'Rules',
      choices: RULES.map((rules) => ({
        id: rules.id,
        label: `${rules.label}: ${rules.blurb}`,
      })),
    },
  ],

  init: (rng, options) =>
    newGame(
      pickAnswer(rng),
      options.rules === 'strict' ? 'strict' : 'standard',
    ),

  apply(state, raw) {
    const action = parse(raw)
    if (!action) return null
    const next = submit({ ...state, typed: action.word, refusal: null })
    // Too short, not a word, or against Strict rules: no guess is used.
    if (next.guesses.length === state.guesses.length) return null
    return next
  },

  // The most letters any one guess has had in the right place.
  progress(state) {
    if (status(state) === 'won') return 1
    const best = Math.max(
      0,
      ...state.guesses.map(
        (guess) => guess.marks.filter((mark) => mark === 'right').length,
      ),
    )
    return best / WORD_LENGTH
  },

  finished(state) {
    const result = status(state)
    return result === 'playing' ? null : result
  },

  view: (state) => ({
    rules: state.rules,
    guesses: state.guesses,
    answer: status(state) === 'playing' ? null : state.answer,
  }),
})
