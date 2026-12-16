import { describe, expect, it } from 'vitest'
import { dartAt, MISS_DART } from './fixtures'
import type { TargetId } from './board'
import {
  canThrow,
  dartsLeft,
  newMatch,
  nextLeg,
  passTurn,
  throwDart,
  visitTotal,
  type Match,
  type Outcome,
  type Seat,
} from './game'

/** Throws each named dart in turn, returning the match and every outcome. */
function play(match: Match, ...ids: (TargetId | 'miss')[]) {
  const outcomes: Outcome[] = []
  for (const id of ids) {
    const result = throwDart(match, id === 'miss' ? MISS_DART : dartAt(id))
    match = result.match
    outcomes.push(result.outcome)
  }
  return { match, outcomes }
}

/** A match with `seat` to throw on `remaining`, by setting it up directly. */
function on(remaining: number, seat: Seat = 0, match = newMatch()): Match {
  const scores: [number, number] = [
    match.leg.remaining[0],
    match.leg.remaining[1],
  ]
  scores[seat] = remaining
  return {
    ...match,
    leg: {
      ...match.leg,
      remaining: scores,
      toThrow: seat,
      visitStart: remaining,
    },
  }
}

describe('a visit', () => {
  it('subtracts each dart from the thrower', () => {
    const { match, outcomes } = play(newMatch(), 'T20')
    expect(match.leg.remaining).toEqual([441, 501])
    expect(outcomes).toEqual(['continue'])
    expect(dartsLeft(match.leg)).toBe(2)
  })

  it('a miss scores nothing but uses up a dart', () => {
    const { match } = play(newMatch(), 'miss')
    expect(match.leg.remaining[0]).toBe(501)
    expect(dartsLeft(match.leg)).toBe(2)
  })

  it('is three darts, then the other player throws', () => {
    const { match, outcomes } = play(newMatch(), 'T20', 'T20', 'T20')
    expect(outcomes).toEqual(['continue', 'continue', 'visit-over'])
    expect(visitTotal(match.leg)).toBe(180)
    expect(canThrow(match)).toBe(false)

    const next = passTurn(match)
    expect(next.leg.toThrow).toBe(1)
    expect(next.leg.darts).toEqual([])
    expect(next.leg.remaining).toEqual([321, 501])
    expect(canThrow(next)).toBe(true)
  })

  it('refuses a dart once the visit is over', () => {
    const { match } = play(newMatch(), 'T20', 'T20', 'T20')
    expect(() => throwDart(match, dartAt('T20'))).toThrow()
  })
})

describe('busts', () => {
  it('going below zero is a bust', () => {
    const { match, outcomes } = play(on(30), 'T20')
    expect(outcomes).toEqual(['bust'])
    expect(match.leg.remaining[0]).toBe(30)
  })

  it('leaving exactly 1 is a bust', () => {
    const { match, outcomes } = play(on(21), 'S20')
    expect(outcomes).toEqual(['bust'])
    expect(match.leg.remaining[0]).toBe(21)
  })

  it('reaching zero with a single is a bust', () => {
    const { match, outcomes } = play(on(20), 'S20')
    expect(outcomes).toEqual(['bust'])
    expect(match.leg.remaining[0]).toBe(20)
    expect(match.leg.winner).toBeNull()
  })

  it('reaching zero with the outer bull is a bust', () => {
    expect(play(on(25), 'outer-bull').outcomes).toEqual(['bust'])
  })

  it('restores the score from the start of the visit, cancelling earlier darts', () => {
    const { match, outcomes } = play(on(50), 'S20', 'T20')
    expect(outcomes).toEqual(['continue', 'bust'])
    expect(match.leg.remaining[0]).toBe(50)
    expect(visitTotal(match.leg)).toBe(0)
  })

  it('ends the visit at once, even with darts left', () => {
    const { match } = play(on(30), 'T20')
    expect(canThrow(match)).toBe(false)
    expect(dartsLeft(match.leg)).toBe(0)
    expect(passTurn(match).leg.toThrow).toBe(1)
  })
})

describe('finishing and legs', () => {
  it('finishing on a double wins the leg', () => {
    const { match, outcomes } = play(
      on(40, 0, newMatch({ start: 501, legsToWin: 2 })),
      'D20',
    )
    expect(outcomes).toEqual(['leg'])
    expect(match.leg.winner).toBe(0)
    expect(match.legsWon).toEqual([1, 0])
    expect(match.winner).toBeNull()
  })

  it('finishing on the bull wins the leg', () => {
    const { match, outcomes } = play(on(50), 'bull')
    expect(outcomes).toEqual(['match'])
    expect(match.winner).toBe(0)
  })

  it('a finish with the first dart ends the visit at once', () => {
    const { match } = play(on(32), 'D16')
    expect(match.leg.darts).toHaveLength(1)
    expect(canThrow(match)).toBe(false)
  })

  it('alternates the first thrower from leg to leg, whoever wins', () => {
    let match = newMatch({ start: 501, legsToWin: 3 }, 1)
    expect(match.leg.toThrow).toBe(1)

    // Seat 1 starts and wins leg 1 ...
    match = play(on(40, 1, match), 'D20').match
    match = nextLeg(match)
    expect(match.leg.toThrow).toBe(0)
    expect(match.leg.remaining).toEqual([501, 501])

    // ... seat 1 wins leg 2 as well, and still seat 1 starts leg 3.
    match = play(on(40, 1, match), 'D20').match
    match = nextLeg(match)
    expect(match.legsWon).toEqual([0, 2])
    expect(match.leg.toThrow).toBe(1)
  })

  it('ends the match at the chosen number of legs and stops play', () => {
    let match = newMatch({ start: 501, legsToWin: 2 })
    match = nextLeg(play(on(40, 0, match), 'D20').match)
    const { match: done, outcomes } = play(on(40, 0, match), 'D20')
    expect(outcomes).toEqual(['match'])
    expect(done.winner).toBe(0)
    expect(done.legsWon).toEqual([2, 0])
    expect(canThrow(done)).toBe(false)
    expect(nextLeg(done)).toBe(done)
    expect(passTurn(done)).toBe(done)
  })

  it('starts both players on 301 when 301 is chosen', () => {
    const match = newMatch({ start: 301, legsToWin: 1 })
    expect(match.leg.remaining).toEqual([301, 301])
  })

  it('never changes the match it was given', () => {
    const match = newMatch()
    play(match, 'T20', 'T20', 'T20')
    expect(match.leg.remaining).toEqual([501, 501])
    expect(match.leg.darts).toEqual([])
  })
})

describe('edge cases', () => {
  it('checks out 170 with treble 20, treble 20 and the bull', () => {
    const { match, outcomes } = play(on(170), 'T20', 'T20', 'bull')
    expect(outcomes).toEqual(['continue', 'continue', 'match'])
    expect(match.leg.remaining[0]).toBe(0)
    expect(match.winner).toBe(0)
  })

  it('busts on the third dart and cancels the first two', () => {
    const { match, outcomes } = play(on(100), 'T20', 'S20', 'T20')
    expect(outcomes).toEqual(['continue', 'continue', 'bust'])
    expect(match.leg.remaining[0]).toBe(100)
    expect(dartsLeft(match.leg)).toBe(0)
    expect(passTurn(match).leg.toThrow).toBe(1)
  })

  it('busts on a treble that reaches exactly zero', () => {
    const { match, outcomes } = play(on(60), 'T20')
    expect(outcomes).toEqual(['bust'])
    expect(match.leg.remaining[0]).toBe(60)
  })

  it('lets the second thrower win the leg too, and counts it for them', () => {
    let match = passTurn(play(on(501, 0), 'miss', 'miss', 'miss').match)
    match = on(32, 1, match)
    const result = play(match, 'D16')
    expect(result.outcomes).toEqual(['match'])
    expect(result.match.legsWon).toEqual([0, 1])
    expect(result.match.winner).toBe(1)
  })

  it('ignores turn-passing and next-leg calls that do not apply', () => {
    const mid = play(on(501), 'T20').match
    expect(passTurn(mid)).toBe(mid)
    expect(nextLeg(mid)).toBe(mid)
    const won = play(on(40), 'D20').match
    expect(won.winner).toBe(0)
    expect(nextLeg(won)).toBe(won)
    expect(canThrow(won)).toBe(false)
  })
})
