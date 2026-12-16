import type { Difficulty } from '../shared/difficulty'
import type { PlayerCount } from './game'

/**
 * Yacht's own pre-game flow. It does not use the setup the Tic Tac Toe games
 * share: that one assumes exactly two sides, a coin toss and a mark to pick,
 * while Yacht seats one to four players who all share the same dice. There is
 * no toss or opening roll either — seat 1 simply starts. The shape is kept the
 * same as the shared flow, though: a plain record filled in one screen at a
 * time, with `stepFor` and `back` deciding the screens.
 *
 *   players → seats → difficulty (only with a computer seat) → play
 */

export type SeatKind = 'person' | 'computer'

export interface YachtSetup {
  players: PlayerCount | null
  /** Who sits in each seat; `null` until the seat screen is confirmed. */
  kinds: readonly SeatKind[] | null
  /** Only ever set when at least one seat in play is the computer. */
  difficulty: Difficulty | null
}

export const EMPTY_SETUP: YachtSetup = {
  players: null,
  kinds: null,
  difficulty: null,
}

/** What the seat screen offers before anything is changed. */
export const DEFAULT_KINDS: readonly SeatKind[] = [
  'person',
  'computer',
  'computer',
  'computer',
]

export type Step = 'players' | 'seats' | 'difficulty' | 'play'

/** The seats in play, 0-based. */
export function seats(setup: YachtSetup): number[] {
  return Array.from({ length: setup.players ?? 0 }, (_, seat) => seat)
}

export function isComputerSeat(setup: YachtSetup, seat: number): boolean {
  return setup.kinds?.[seat] === 'computer'
}

/** True when some seat in play is the computer, so a difficulty is needed. */
export function hasComputer(setup: YachtSetup): boolean {
  return seats(setup).some((seat) => isComputerSeat(setup, seat))
}

/** "Player 1" for a person, "Computer 2" for the computer: by seat number. */
export function seatName(setup: YachtSetup, seat: number): string {
  return `${isComputerSeat(setup, seat) ? 'Computer' : 'Player'} ${seat + 1}`
}

export function stepFor(setup: YachtSetup): Step {
  if (setup.players === null) return 'players'
  if (setup.kinds === null) return 'seats'
  if (hasComputer(setup) && setup.difficulty === null) return 'difficulty'
  return 'play'
}

/**
 * The setup a Back button should return to, or `null` to leave for the menu.
 * The play screen has no Back: leaving mid-game is not offered, matching the
 * other games, so `back` from play is only reached by a caller that means it.
 */
export function back(setup: YachtSetup): YachtSetup | null {
  switch (stepFor(setup)) {
    case 'players':
      return null
    case 'seats':
      return { ...setup, players: null }
    case 'difficulty':
      return { ...setup, kinds: null }
    case 'play':
      // With no computer seat there was no difficulty screen to return to.
      return hasComputer(setup)
        ? { ...setup, difficulty: null }
        : { ...setup, kinds: null, difficulty: null }
  }
}
