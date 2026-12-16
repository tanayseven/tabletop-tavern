import { cards, type Card } from './cards'
import { startHand, type Game, type Play, type Seat } from './game'

/**
 * Prepared deals and positions for the tests, the same deals the design doc's
 * mockup uses. Hands are listed You, West, North, East.
 */

export const BASE_DEAL: readonly Card[][] = [
  cards('4C 9C AC 3D 8D QD 2S 7S JS 4H 8H JH AH'),
  cards('2C 5C 10C 2D 6D 10D KD 4S 9S KS 2H 6H 10H'),
  cards('3C 6C JC KC 4D 7D JD 5S 8S QS 3H 7H QH'),
  cards('7C 8C QC 5D 9D AD 3S 6S 10S AS 5H 9H KH'),
]

/** As the base deal, but you hold the 2♣ and West the 4♣. */
export const LEAD_DEAL: readonly Card[][] = [
  cards('2C 9C AC 3D 8D QD QS 7S JS 4H 8H JH AH'),
  cards('4C 5C 10C 2D 6D 10D KD 4S 9S KS 2H 6H 10H'),
  cards('3C 6C JC KC 4D 7D JD 5S 8S 2S 3H 7H QH'),
  cards('7C 8C QC 5D 9D AD 3S 6S 10S AS 5H 9H KH'),
]

/** A mid-hand position: fresh deal, then `overrides` laid over it. */
export function position(
  overrides: Partial<Game> & { hands: readonly (readonly Card[])[] },
): Game {
  return {
    ...startHand({ hands: BASE_DEAL, handNumber: 4 }),
    trickNumber: 1,
    ...overrides,
  }
}

/** `plays('W:2C N:3C')` -- a trick so far, seat letters in play order. */
export function plays(text: string): Play[] {
  const seats: Record<string, Seat> = { Y: 0, W: 1, N: 2, E: 3 }
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((entry) => {
      const [who, card] = entry.split(':')
      return { seat: seats[who], card: cards(card)[0] }
    })
}
