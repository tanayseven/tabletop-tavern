import type { Difficulty } from '../shared/difficulty'
import type { CourseChoice } from './course'

/**
 * Mini Golf's own pre-game flow. It does not use the setup the Tic Tac Toe
 * games share: that one assumes exactly two sides, a coin toss between them
 * and a mark to pick, while this game seats one to four players and draws an
 * order for all of them instead. The shape is kept the same, though -- a
 * plain record filled in one screen at a time, with `stepFor` and `back`
 * deciding the screens -- so the flows read alike.
 *
 *   players → seats (two or more players) → difficulty (only with a computer
 *   seat) → course → order of play → play
 */

export type SeatKind = 'person' | 'computer'

export interface GolfSetup {
  players: number | null
  /** Who plays each seat; `null` until confirmed. */
  kinds: readonly SeatKind[] | null
  /** Only ever set when at least one seat is the computer. */
  difficulty: Difficulty | null
  course: CourseChoice | null
  /** The first hole's order, drawn when the course is chosen. */
  order: readonly number[] | null
  started: boolean
}

export const EMPTY_SETUP: GolfSetup = {
  players: null,
  kinds: null,
  difficulty: null,
  course: null,
  order: null,
  started: false,
}

export const PLAYER_COUNTS = [1, 2, 3, 4] as const

/** What the seat screen offers before anything is changed. */
export const DEFAULT_KINDS: readonly SeatKind[] = [
  'person',
  'computer',
  'computer',
  'computer',
]

export type Step =
  'players' | 'seats' | 'difficulty' | 'course' | 'order' | 'play'

/**
 * Records the player count. A single player is always a person, so their
 * seat screen is skipped by filling it in here.
 */
export function choosePlayers(setup: GolfSetup, players: number): GolfSetup {
  return {
    ...setup,
    players,
    kinds: players === 1 ? ['person'] : null,
  }
}

export function isComputerSeat(setup: GolfSetup, seat: number): boolean {
  return setup.kinds?.[seat] === 'computer'
}

/** True when some seat is the computer, so a difficulty is needed. */
export function hasComputer(setup: GolfSetup): boolean {
  return (setup.kinds ?? []).some((kind) => kind === 'computer')
}

export function stepFor(setup: GolfSetup): Step {
  if (setup.players === null) return 'players'
  if (setup.kinds === null) return 'seats'
  if (hasComputer(setup) && setup.difficulty === null) return 'difficulty'
  if (setup.course === null || setup.order === null) return 'course'
  if (!setup.started) return 'order'
  return 'play'
}

/**
 * The setup a Back button should return to, or `null` to leave for the menu.
 *
 * Stepping back from the order of play discards the draw, so it is drawn
 * afresh rather than replayed -- as the coin toss is in the Tic Tac Toe games.
 */
export function back(setup: GolfSetup): GolfSetup | null {
  switch (stepFor(setup)) {
    case 'players':
      return null
    case 'seats':
      return { ...setup, players: null }
    case 'difficulty':
      return { ...setup, kinds: null }
    case 'course':
      if (hasComputer(setup)) return { ...setup, difficulty: null }
      // One player had no seat screen to return to.
      return setup.players === 1
        ? { ...setup, players: null, kinds: null }
        : { ...setup, kinds: null, difficulty: null }
    case 'order':
      return { ...setup, course: null, order: null }
    case 'play':
      return { ...setup, order: null, course: null, started: false }
  }
}
