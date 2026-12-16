import { describe, expect, it } from 'vitest'
import { openingRoll } from './game'
import { back, EMPTY_SETUP, stepFor, type LiarsSetup } from './setup'

const opening = openingRoll(2, () => 0.9)

describe('the setup flow', () => {
  it('goes players, difficulty, opening roll, play', () => {
    let s: LiarsSetup = { ...EMPTY_SETUP }
    expect(stepFor(s)).toBe('players')
    s = { ...s, players: 3 }
    expect(stepFor(s)).toBe('difficulty')
    s = { ...s, difficulty: 'hard' }
    expect(stepFor(s)).toBe('opening')
    s = { ...s, opening }
    expect(stepFor(s)).toBe('opening')
    s = { ...s, started: true }
    expect(stepFor(s)).toBe('play')
  })

  it('steps back one screen at a time, and leaves from the first', () => {
    const full: LiarsSetup = {
      players: 4,
      difficulty: 'easy',
      opening,
      started: false,
    }
    // Back from a shown roll undoes it, so it is rolled again.
    expect(back(full)).toEqual({ ...full, opening: null })
    expect(back({ ...full, opening: null })).toEqual({
      ...full,
      opening: null,
      difficulty: null,
    })
    expect(back({ ...EMPTY_SETUP, players: 2 })).toEqual(EMPTY_SETUP)
    expect(back(EMPTY_SETUP)).toBeNull()
  })
})
