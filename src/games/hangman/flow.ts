import type { Difficulty } from '../shared/difficulty'
import { tossWinner, type Coin, type Mode, type Role } from '../shared/setup'
import type { Seat } from './game'

/**
 * Hangman's pre-game setup. It takes the shared flow's steps but only the ones
 * that mean something here, so it can't reuse the shared `Setup` as is:
 *
 * - Player vs Computer is mode, then difficulty, then play. The computer only
 *   deals and the player only guesses, so there is nothing to toss for.
 * - Player vs Player is mode, then the coin toss, then the toss winner's
 *   choice of side -- set the first word or guess it -- in place of X or O.
 *
 * The coin and the toss rule are still the shared ones.
 */
export interface HangmanSetup {
  /** `null` until the mode is chosen — the first setup screen. */
  mode: Mode | null
  /** Only ever set for `pvc`. */
  difficulty: Difficulty | null
  call: Coin | null
  flip: Coin | null
  /** Who sets the first word. Only ever set for `pvp`. */
  firstSetter: Seat | null
}

export const EMPTY_SETUP: HangmanSetup = {
  mode: null,
  difficulty: null,
  call: null,
  flip: null,
  firstSetter: null,
}

export type Step = 'mode' | 'difficulty' | 'toss' | 'side' | 'play'

/** Player 1 always calls the coin, so they hold the shared flow's first role. */
export function seatOf(role: Role): Seat {
  return role === 'first' ? 'p1' : 'p2'
}

/** The seat that won the toss, or `null` before it has been flipped. */
export function tossWinnerSeat(setup: HangmanSetup): Seat | null {
  if (setup.call === null || setup.flip === null) return null
  return seatOf(tossWinner(setup.call, setup.flip))
}

export function stepFor(setup: HangmanSetup): Step {
  if (setup.mode === null) return 'mode'
  if (setup.mode === 'pvc') {
    return setup.difficulty === null ? 'difficulty' : 'play'
  }
  if (setup.call === null || setup.flip === null) return 'toss'
  if (setup.firstSetter === null) return 'side'
  return 'play'
}

/**
 * The toss winner's choice: setting the first word makes them the setter,
 * guessing it makes the other player the setter.
 */
export function chooseSide(
  setup: HangmanSetup,
  choice: 'set' | 'guess',
): HangmanSetup {
  const winner = tossWinnerSeat(setup) ?? 'p1'
  const firstSetter = choice === 'set' ? winner : winner === 'p1' ? 'p2' : 'p1'
  return { ...setup, firstSetter }
}

/**
 * The setup a Back button should return to, or `null` to leave for the menu.
 *
 * Stepping back from the side choice clears the toss, so it is re-flipped
 * rather than replayed, as in the shared flow. Stepping back from play -- in
 * two-player games that means from the word entry -- returns to the side
 * choice.
 */
export function back(setup: HangmanSetup): HangmanSetup | null {
  switch (stepFor(setup)) {
    case 'mode':
      return null
    case 'difficulty':
    case 'toss':
      return { ...EMPTY_SETUP }
    case 'side':
      return { ...setup, call: null, flip: null }
    case 'play':
      return setup.mode === 'pvc'
        ? { ...setup, difficulty: null }
        : { ...setup, firstSetter: null }
  }
}
