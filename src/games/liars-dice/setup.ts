import type { Difficulty } from '../shared/difficulty'
import type { OpeningRoll, PlayerCount } from './game'

/**
 * Liar's Dice's own pre-game flow. It does not use the setup the Tic Tac Toe
 * games share: that one assumes exactly two sides, a coin toss and a mark to
 * pick, while this game seats up to four with no mark at all — and has no
 * Player vs Player mode, because two people on one screen would see each
 * other's cups. The shape is kept the same, though — a plain record filled in
 * one screen at a time, with `stepFor` and `back` deciding the screens.
 *
 *   players → difficulty → opening roll → play
 */

export interface LiarsSetup {
  players: PlayerCount | null
  /** One level, shared by every computer player. */
  difficulty: Difficulty | null
  /** Rolled on the opening screen, which stays up until it is acknowledged. */
  opening: OpeningRoll | null
  started: boolean
}

export const EMPTY_SETUP: LiarsSetup = {
  players: null,
  difficulty: null,
  opening: null,
  started: false,
}

export type Step = 'players' | 'difficulty' | 'opening' | 'play'

export function stepFor(setup: LiarsSetup): Step {
  if (setup.players === null) return 'players'
  if (setup.difficulty === null) return 'difficulty'
  if (!setup.started) return 'opening'
  return 'play'
}

/**
 * The setup a Back button should return to, or `null` to leave for the menu.
 *
 * Stepping back from a shown opening roll undoes it, so it is rolled again
 * rather than replayed — as the coin toss is in the Tic Tac Toe games.
 */
export function back(setup: LiarsSetup): LiarsSetup | null {
  switch (stepFor(setup)) {
    case 'players':
      return null
    case 'difficulty':
      return { ...setup, players: null }
    case 'opening':
      if (setup.opening) return { ...setup, opening: null }
      return { ...setup, difficulty: null }
    case 'play':
      return { ...setup, opening: null, started: false }
  }
}
