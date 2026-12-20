import { describe, expect, it, vi } from 'vitest'
import {
  back,
  EMPTY_SETUP,
  flipCoin,
  isComputer,
  randomMark,
  roleLabel,
  roleOf,
  stepFor,
  tossWinner,
  withToss,
  type Setup,
} from './setup'

const pvc: Setup = { ...EMPTY_SETUP, mode: 'pvc', difficulty: 'hard' }
const pvp: Setup = { ...EMPTY_SETUP, mode: 'pvp' }

describe('tossWinner', () => {
  it('gives it to the caller when the flip matches the call', () => {
    expect(tossWinner('heads', 'heads')).toBe('first')
    expect(tossWinner('tails', 'tails')).toBe('first')
  })

  it('gives it to the other side otherwise', () => {
    expect(tossWinner('heads', 'tails')).toBe('second')
    expect(tossWinner('tails', 'heads')).toBe('second')
  })
})

describe('flipCoin', () => {
  it('can produce either face', () => {
    expect(flipCoin(() => 0.1)).toBe('heads')
    expect(flipCoin(() => 0.9)).toBe('tails')
  })
})

describe('stepFor', () => {
  it('starts at the mode screen', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('mode')
  })

  it('asks for a difficulty only against the computer', () => {
    expect(stepFor({ ...EMPTY_SETUP, mode: 'pvc' })).toBe('difficulty')
    expect(stepFor(pvp)).toBe('toss')
  })

  it('runs the toss, then the mark choice, then play', () => {
    expect(stepFor(pvc)).toBe('toss')
    const tossed: Setup = { ...pvc, call: 'heads', flip: 'heads' }
    expect(stepFor(tossed)).toBe('mark')
    expect(stepFor({ ...tossed, startingMark: 'X' })).toBe('play')
  })
})

describe('back', () => {
  it('leaves for the menu from the mode screen', () => {
    expect(back(EMPTY_SETUP)).toBeNull()
  })

  it('returns to the mode screen from difficulty', () => {
    expect(stepFor(back({ ...EMPTY_SETUP, mode: 'pvc' })!)).toBe('mode')
  })

  it('skips the difficulty screen going back in hot-seat play', () => {
    expect(stepFor(back(pvp)!)).toBe('mode')
  })

  it('returns to difficulty from the toss against the computer', () => {
    expect(stepFor(back(pvc)!)).toBe('difficulty')
  })

  // The design doc is explicit: stepping back undoes the toss so it is
  // re-flipped, rather than replaying the same result.
  it('undoes the toss when stepping back from the mark choice', () => {
    const tossed: Setup = { ...pvc, call: 'heads', flip: 'heads' }
    const previous = back(tossed)!
    expect(stepFor(previous)).toBe('toss')
    expect(previous.call).toBeNull()
    expect(previous.flip).toBeNull()
  })
})

describe('roleLabel', () => {
  it('names the sides differently for hot-seat and computer play', () => {
    expect(roleLabel('pvc', 'first')).toBe('Player')
    expect(roleLabel('pvc', 'second')).toBe('Computer')
    expect(roleLabel('pvp', 'first')).toBe('Player 1')
    expect(roleLabel('pvp', 'second')).toBe('Player 2')
  })
})

describe('roleOf / isComputer', () => {
  it('gives the toss winner the mark they chose', () => {
    // Player called right, so they pick — they take O and move first.
    const setup: Setup = {
      ...pvc,
      call: 'heads',
      flip: 'heads',
      startingMark: 'O',
    }
    expect(roleOf(setup, 'O')).toBe('first')
    expect(roleOf(setup, 'X')).toBe('second')
    expect(isComputer(setup, 'X')).toBe(true)
    expect(isComputer(setup, 'O')).toBe(false)
  })

  it('gives the computer the starting mark when it wins the toss', () => {
    const setup: Setup = {
      ...pvc,
      call: 'heads',
      flip: 'tails',
      startingMark: 'X',
    }
    expect(roleOf(setup, 'X')).toBe('second')
    expect(isComputer(setup, 'X')).toBe(true)
    expect(isComputer(setup, 'O')).toBe(false)
  })

  it('never reports a computer in hot-seat play', () => {
    const setup: Setup = {
      ...pvp,
      call: 'heads',
      flip: 'tails',
      startingMark: 'X',
    }
    expect(isComputer(setup, 'X')).toBe(false)
    expect(isComputer(setup, 'O')).toBe(false)
  })
})

describe('randomMark', () => {
  it('splits at a half', () => {
    expect(randomMark(() => 0)).toBe('X')
    expect(randomMark(() => 0.49)).toBe('X')
    expect(randomMark(() => 0.5)).toBe('O')
  })
})

describe('withToss', () => {
  it('records the call and flip, leaving the mark to the human who won', () => {
    const pick = vi.fn(() => 'O' as const)
    const next = withToss(pvc, 'heads', 'heads', pick)
    expect(next).toEqual({ ...pvc, call: 'heads', flip: 'heads' })
    expect(stepFor(next)).toBe('mark')
    expect(pick).not.toHaveBeenCalled()
  })

  it('lets the computer pick its own mark when it wins, skipping that screen', () => {
    const next = withToss(pvc, 'heads', 'tails', () => 'O')
    expect(next.startingMark).toBe('O')
    expect(stepFor(next)).toBe('play')
  })

  it('never picks for a hot-seat loser: they choose on the mark screen', () => {
    const pick = vi.fn(() => 'X' as const)
    const next = withToss(pvp, 'heads', 'tails', pick)
    expect(next.startingMark).toBeNull()
    expect(pick).not.toHaveBeenCalled()
  })

  it('keeps any extra fields of a game-specific setup', () => {
    const extended = { ...pvc, size: 5 }
    expect(withToss(extended, 'tails', 'tails', () => 'X').size).toBe(5)
  })
})
