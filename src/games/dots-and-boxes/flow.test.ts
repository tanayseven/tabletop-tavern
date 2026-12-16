import { describe, expect, it } from 'vitest'
import { EMPTY_SETUP, type Setup } from '../shared/setup'
import {
  backFrom,
  BOARD_SIZES,
  DEFAULT_SIZE,
  stageFor,
  type Flow,
} from './flow'

const pvc: Setup = { ...EMPTY_SETUP, mode: 'pvc', difficulty: 'hard' }
const pvp: Setup = { ...EMPTY_SETUP, mode: 'pvp' }
const tossed: Setup = { ...pvp, call: 'heads', flip: 'heads' }

describe('stageFor', () => {
  it('asks for the size after difficulty, before the toss', () => {
    expect(stageFor({ setup: EMPTY_SETUP, size: null })).toBe('mode')
    expect(
      stageFor({ setup: { ...EMPTY_SETUP, mode: 'pvc' }, size: null }),
    ).toBe('difficulty')
    expect(stageFor({ setup: pvc, size: null })).toBe('size')
    expect(stageFor({ setup: pvc, size: 4 })).toBe('toss')
  })

  it('goes straight from mode to size in hot-seat play', () => {
    expect(stageFor({ setup: pvp, size: null })).toBe('size')
  })

  it('then follows the shared flow to the mark and play', () => {
    expect(stageFor({ setup: tossed, size: 3 })).toBe('mark')
    expect(stageFor({ setup: { ...tossed, startingMark: 'O' }, size: 3 })).toBe(
      'play',
    )
  })
})

describe('backFrom', () => {
  it('returns from the size screen to difficulty, or to mode in hot-seat', () => {
    expect(backFrom({ setup: pvc, size: null })).toEqual({
      setup: { ...pvc, difficulty: null },
      size: null,
    })
    expect(backFrom({ setup: pvp, size: null })).toEqual({
      setup: { ...pvp, mode: null },
      size: null,
    })
  })

  it('returns from the toss to the size screen', () => {
    const flow: Flow = { setup: pvc, size: 5 }
    expect(stageFor(backFrom(flow)!)).toBe('size')
  })

  it('un-does the toss when stepping back from the mark choice', () => {
    const back = backFrom({ setup: tossed, size: 3 })!
    expect(back.setup.call).toBeNull()
    expect(back.setup.flip).toBeNull()
    expect(back.size).toBe(3)
    expect(stageFor(back)).toBe('toss')
  })

  it('leaves for the menu from the mode screen', () => {
    expect(backFrom({ setup: EMPTY_SETUP, size: null })).toBeNull()
  })
})

describe('board sizes', () => {
  it('offers 3×3, 4×4 and 5×5, with 4×4 preselected', () => {
    expect(BOARD_SIZES.map((s) => s.size)).toEqual([3, 4, 5])
    expect(DEFAULT_SIZE).toBe(4)
  })
})
