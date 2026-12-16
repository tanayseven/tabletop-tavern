import type { Difficulty } from '../shared/difficulty'
import type { Target } from './game'

/**
 * Hearts' own pre-game flow. It does not use the setup the Tic Tac Toe games
 * share: that one assumes two sides, a coin to toss between them and a mark to
 * pick, while Hearts has four seats and the cards settle who leads -- whoever
 * holds the 2♣. The shape is kept the same, though -- a plain record filled in
 * one screen at a time, with `stepFor` and `back` deciding the screens.
 *
 *   difficulty → length → play
 */

export interface HeartsSetup {
  /** One level for all three computer seats. */
  difficulty: Difficulty | null
  target: Target | null
}

export const EMPTY_SETUP: HeartsSetup = { difficulty: null, target: null }

export const LENGTHS: readonly {
  target: Target
  label: string
  blurb: string
}[] = [
  { target: 100, label: 'To 100 points', blurb: 'The standard game.' },
  {
    target: 50,
    label: 'To 50 points',
    blurb: 'A short game, about half as many hands.',
  },
]

export type Step = 'difficulty' | 'length' | 'play'

export function stepFor(setup: HeartsSetup): Step {
  if (setup.difficulty === null) return 'difficulty'
  if (setup.target === null) return 'length'
  return 'play'
}

/** The setup a Back button should return to, or `null` to leave for the menu. */
export function back(setup: HeartsSetup): HeartsSetup | null {
  switch (stepFor(setup)) {
    case 'difficulty':
      return null
    case 'length':
      return { ...setup, difficulty: null }
    case 'play':
      return { ...setup, target: null }
  }
}
