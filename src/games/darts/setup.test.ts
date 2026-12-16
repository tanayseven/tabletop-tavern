import { describe, expect, it } from 'vitest'
import {
  back,
  chooseOrder,
  EMPTY_SETUP,
  firstThrower,
  recordToss,
  stepFor,
  type DartsSetup,
} from './setup'

const OPTIONS = { start: 501, legsToWin: 1 } as const

describe('the darts setup flow', () => {
  it('runs mode, difficulty, options, toss, order, play', () => {
    let setup: DartsSetup = { ...EMPTY_SETUP }
    expect(stepFor(setup)).toBe('mode')
    setup = { ...setup, mode: 'pvc' }
    expect(stepFor(setup)).toBe('difficulty')
    setup = { ...setup, difficulty: 'medium' }
    expect(stepFor(setup)).toBe('options')
    setup = { ...setup, options: OPTIONS }
    expect(stepFor(setup)).toBe('toss')
    setup = recordToss(setup, 'heads', 'heads')
    expect(stepFor(setup)).toBe('order')
    setup = chooseOrder(setup, true)
    expect(stepFor(setup)).toBe('play')
  })

  it('skips difficulty for hot-seat play', () => {
    expect(stepFor({ ...EMPTY_SETUP, mode: 'pvp' })).toBe('options')
  })

  it('skips the order screen when the computer wins the toss: it throws first', () => {
    const setup = recordToss(
      { ...EMPTY_SETUP, mode: 'pvc', difficulty: 'easy', options: OPTIONS },
      'heads',
      'tails',
    )
    expect(stepFor(setup)).toBe('play')
    expect(firstThrower(setup)).toBe(1)
  })

  it('lets the toss winner throw first or second', () => {
    const base = recordToss(
      { ...EMPTY_SETUP, mode: 'pvp', options: OPTIONS },
      'heads',
      'tails',
    )
    // Player 2 won the toss.
    expect(firstThrower(chooseOrder(base, true))).toBe(1)
    expect(firstThrower(chooseOrder(base, false))).toBe(0)

    const won = recordToss(
      { ...EMPTY_SETUP, mode: 'pvp', options: OPTIONS },
      'tails',
      'tails',
    )
    expect(firstThrower(chooseOrder(won, true))).toBe(0)
    expect(firstThrower(chooseOrder(won, false))).toBe(1)
  })

  it('goes back one screen at a time', () => {
    const atOptions: DartsSetup = {
      ...EMPTY_SETUP,
      mode: 'pvc',
      difficulty: 'hard',
    }
    expect(stepFor(back(atOptions)!)).toBe('difficulty')
    expect(stepFor(back({ ...EMPTY_SETUP, mode: 'pvp' })!)).toBe('mode')

    const atToss = { ...atOptions, options: OPTIONS }
    expect(stepFor(back(atToss)!)).toBe('options')

    const atOrder = recordToss(atToss, 'heads', 'heads')
    const fromOrder = back(atOrder)!
    expect(stepFor(fromOrder)).toBe('toss')
    expect(fromOrder.options).toEqual(OPTIONS)

    expect(back(EMPTY_SETUP)).toBeNull()
  })
})
