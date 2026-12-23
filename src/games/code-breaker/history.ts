import type { Row } from './game'

/** A submitted guess in the numbers on its pegs, with its feedback. */
export function guessText({ guess, feedback }: Row): string {
  return (
    `${guess.join(' ')}: ${feedback.right} right place, ` +
    `${feedback.wrong} wrong place`
  )
}
