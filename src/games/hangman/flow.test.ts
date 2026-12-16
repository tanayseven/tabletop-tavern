import { describe, expect, it } from 'vitest'
import {
  back,
  chooseSide,
  EMPTY_SETUP,
  stepFor,
  tossWinnerSeat,
  type HangmanSetup,
} from './flow'

const solo: HangmanSetup = { ...EMPTY_SETUP, mode: 'pvc' }
const duo: HangmanSetup = { ...EMPTY_SETUP, mode: 'pvp' }
/** Player 1 called heads and it came up heads. */
const tossed: HangmanSetup = { ...duo, call: 'heads', flip: 'heads' }

describe('stepFor', () => {
  it('starts at the mode choice', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('mode')
  })

  it('goes from difficulty straight to play alone, with no toss', () => {
    expect(stepFor(solo)).toBe('difficulty')
    expect(stepFor({ ...solo, difficulty: 'hard' })).toBe('play')
  })

  it('tosses, then lets the toss winner choose a side, with two players', () => {
    expect(stepFor(duo)).toBe('toss')
    expect(stepFor(tossed)).toBe('side')
    expect(stepFor({ ...tossed, firstSetter: 'p2' })).toBe('play')
  })
})

describe('chooseSide', () => {
  it('makes the toss winner the setter when they choose to set', () => {
    expect(chooseSide(tossed, 'set').firstSetter).toBe('p1')
  })

  it('makes the other player the setter when the winner chooses to guess', () => {
    expect(chooseSide(tossed, 'guess').firstSetter).toBe('p2')
  })

  it('gives the choice to Player 2 when Player 1 calls wrong', () => {
    const lost = { ...duo, call: 'heads' as const, flip: 'tails' as const }
    expect(tossWinnerSeat(lost)).toBe('p2')
    expect(chooseSide(lost, 'set').firstSetter).toBe('p2')
  })
})

describe('back', () => {
  it('leaves for the menu from the mode choice', () => {
    expect(back(EMPTY_SETUP)).toBeNull()
  })

  it('returns to the mode choice from difficulty and from the toss', () => {
    expect(stepFor(back(solo)!)).toBe('mode')
    expect(stepFor(back(duo)!)).toBe('mode')
  })

  it('re-flips rather than replays the toss when stepping back from the side', () => {
    expect(back(tossed)).toEqual(duo)
  })

  it('returns to the side choice from the first word entry', () => {
    expect(stepFor(back({ ...tossed, firstSetter: 'p1' })!)).toBe('side')
  })

  it('returns to the difficulty from a solo round', () => {
    expect(stepFor(back({ ...solo, difficulty: 'easy' })!)).toBe('difficulty')
  })
})
