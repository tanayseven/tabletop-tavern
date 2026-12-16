import type { Difficulty } from '../shared/difficulty'
import { MAX_BOWLERS } from './game'

/**
 * Bowling's own pre-game flow. It does not use the setup the Tic Tac Toe
 * games share: that one is built for exactly two sides with a coin toss and a
 * mark to pick, while bowling has one to four bowlers, no toss and no mark --
 * going first gives no advantage when everyone rolls at the same pins. The
 * shape is kept the same, though: a plain record filled in one screen at a
 * time, with `stepFor` and `back` deciding the screens.
 *
 *   bowlers → difficulty (only with a computer seat) → aiming style → play
 */

export type SeatKind = 'person' | 'computer'
export type AimStyle = 'sweep' | 'step'

export interface BowlingSetup {
  /** One per bowler, in seat order; `null` until the bowlers screen is done. */
  kinds: readonly SeatKind[] | null
  /** One per bowler. Person seats carry a level too, but nothing reads it. */
  levels: readonly Difficulty[] | null
  aim: AimStyle | null
}

export const EMPTY_SETUP: BowlingSetup = {
  kinds: null,
  levels: null,
  aim: null,
}

/** Seat 1 starts as a person and the others as computers. */
export const DEFAULT_KINDS: readonly SeatKind[] = [
  'person',
  ...Array<SeatKind>(MAX_BOWLERS - 1).fill('computer'),
]

export const DEFAULT_LEVEL: Difficulty = 'medium'

/**
 * Sweeping is the default, except for players whose device asks for reduced
 * motion, for whom the aim line never swings unless they choose it.
 */
export function defaultAim(reducedMotion: boolean): AimStyle {
  return reducedMotion ? 'step' : 'sweep'
}

export type Step = 'bowlers' | 'difficulty' | 'aim' | 'play'

export function hasComputer(setup: BowlingSetup): boolean {
  return setup.kinds?.includes('computer') ?? false
}

export function stepFor(setup: BowlingSetup): Step {
  if (setup.kinds === null) return 'bowlers'
  if (hasComputer(setup) && setup.levels === null) return 'difficulty'
  if (setup.aim === null) return 'aim'
  return 'play'
}

/** The setup a Back button should return to, or `null` to leave for the menu. */
export function back(setup: BowlingSetup): BowlingSetup | null {
  switch (stepFor(setup)) {
    case 'bowlers':
      return null
    case 'difficulty':
      return { ...setup, kinds: null }
    case 'aim':
      // With no computer seat there was no difficulty screen to return to.
      return hasComputer(setup)
        ? { ...setup, levels: null }
        : { ...setup, kinds: null, levels: null }
    case 'play':
      return { ...setup, aim: null }
  }
}

/** "Bowler 1" for a person, "Computer 2" for a computer, by seat. */
export function seatName(kind: SeatKind, seat: number): string {
  return `${kind === 'computer' ? 'Computer' : 'Bowler'} ${seat + 1}`
}
