import {
  SEATS_FOR,
  type OpeningRoll,
  type PlayerCount,
  type Seat,
} from './game'
import type { LudoDifficulty } from './ai'

/**
 * Ludo's own pre-game flow. It does not use the setup the Tic Tac Toe games
 * share: that one assumes exactly two sides, a coin to toss between them and a
 * mark to pick, while Ludo has up to four sides whose colours come with their
 * seats. The shape is kept the same, though — a plain record filled in one
 * screen at a time, with `stepFor` and `back` deciding the screens — so the
 * two flows read alike.
 *
 *   players → seats → difficulty (only with a computer seat) → opening → play
 */

export type SeatKind = 'person' | 'computer'

export interface LudoSetup {
  players: PlayerCount | null
  /** Who sits in each of the four corners; `null` until confirmed. */
  kinds: readonly SeatKind[] | null
  /** Only ever set when at least one seat in play is the computer. */
  difficulty: LudoDifficulty | null
  /** Rolled on the opening screen, which stays up until it is acknowledged. */
  opening: OpeningRoll | null
  started: boolean
}

export const EMPTY_SETUP: LudoSetup = {
  players: null,
  kinds: null,
  difficulty: null,
  opening: null,
  started: false,
}

/** What the seat screen offers before anything is changed. */
export const DEFAULT_KINDS: readonly SeatKind[] = [
  'person',
  'computer',
  'computer',
  'computer',
]

export type Step = 'players' | 'seats' | 'difficulty' | 'opening' | 'play'

export function activeSeats(setup: LudoSetup): readonly Seat[] {
  return setup.players === null ? [] : SEATS_FOR[setup.players]
}

export function isComputerSeat(setup: LudoSetup, seat: Seat): boolean {
  return setup.kinds?.[seat] === 'computer'
}

/** True when some seat in play is the computer, so a difficulty is needed. */
export function hasComputer(setup: LudoSetup): boolean {
  return activeSeats(setup).some((seat) => isComputerSeat(setup, seat))
}

export function stepFor(setup: LudoSetup): Step {
  if (setup.players === null) return 'players'
  if (setup.kinds === null) return 'seats'
  if (hasComputer(setup) && setup.difficulty === null) return 'difficulty'
  if (!setup.started) return 'opening'
  return 'play'
}

/**
 * The setup a Back button should return to, or `null` to leave for the menu.
 *
 * Stepping back from a shown opening roll returns to the screen that rolls
 * it, so it is rolled afresh rather than replayed — as the coin toss is in the
 * Tic Tac Toe games.
 */
export function back(setup: LudoSetup): LudoSetup | null {
  switch (stepFor(setup)) {
    case 'players':
      return null
    case 'seats':
      return { ...setup, players: null }
    case 'difficulty':
      return { ...setup, kinds: null }
    case 'opening':
      if (setup.opening) return { ...setup, opening: null }
      // With no computer seat there was no difficulty screen to return to.
      return hasComputer(setup)
        ? { ...setup, difficulty: null }
        : { ...setup, kinds: null, difficulty: null }
    case 'play':
      return { ...setup, opening: null, started: false }
  }
}
