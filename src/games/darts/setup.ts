import {
  back as sharedBack,
  roleOf,
  stepFor as sharedStepFor,
  tossWinner,
  type Setup,
} from '../shared/setup'
import type { MatchOptions, Seat } from './game'

/**
 * Darts' pre-game flow is the shared one with one step added and one changed:
 *
 *   mode → difficulty (vs computer) → game options → toss → order → play
 *
 * The options screen (501 or 301, and how many legs) sits before the toss. And
 * there are no marks to pick, so the toss winner chooses to throw first or
 * second instead. That choice is stored in the shared setup's `startingMark`,
 * whose meaning there is "the toss winner owns this mark, and X goes first":
 * a winner who throws first takes X, one who throws second takes O and leaves
 * X -- and the first throw -- to the other side. The shared flow, `roleOf`
 * and `back` then work unchanged.
 */

export interface DartsSetup extends Setup {
  /** `null` until the options screen is confirmed. */
  options: MatchOptions | null
}

export const EMPTY_SETUP: DartsSetup = {
  mode: null,
  difficulty: null,
  call: null,
  flip: null,
  startingMark: null,
  options: null,
}

export type Step = 'mode' | 'difficulty' | 'options' | 'toss' | 'order' | 'play'

export function stepFor(setup: DartsSetup): Step {
  const shared = sharedStepFor(setup)
  if (shared === 'mode' || shared === 'difficulty') return shared
  if (setup.options === null) return 'options'
  return shared === 'mark' ? 'order' : shared
}

/** The setup a Back button should return to, or `null` to leave for the menu. */
export function back(setup: DartsSetup): DartsSetup | null {
  switch (stepFor(setup)) {
    case 'toss':
      return { ...setup, options: null }
    default: {
      // The shared flow sees an unconfirmed options screen as its toss
      // screen, so its Back from there returns to mode or difficulty.
      const previous = sharedBack(setup)
      return previous === null ? null : { ...setup, ...previous }
    }
  }
}

/** The toss winner's choice of throwing order. */
export function chooseOrder(
  setup: DartsSetup,
  throwFirst: boolean,
): DartsSetup {
  return { ...setup, startingMark: throwFirst ? 'X' : 'O' }
}

/**
 * Records the toss. The computer always chooses to throw first when it wins,
 * so its order screen is skipped.
 */
export function recordToss(
  setup: DartsSetup,
  call: Setup['call'],
  flip: Setup['flip'],
): DartsSetup {
  const next = { ...setup, call, flip }
  if (
    call &&
    flip &&
    setup.mode === 'pvc' &&
    tossWinner(call, flip) === 'second'
  ) {
    return chooseOrder(next, true)
  }
  return next
}

/** Which seat throws first in the first leg: whoever holds X. */
export function firstThrower(setup: DartsSetup): Seat {
  return roleOf(setup, 'X') === 'first' ? 0 : 1
}
