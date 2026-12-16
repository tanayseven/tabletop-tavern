import { describe, expect, it } from 'vitest'
import {
  back,
  DEFAULT_KINDS,
  defaultAim,
  EMPTY_SETUP,
  seatName,
  stepFor,
  type BowlingSetup,
} from './setup'

const withComputer: BowlingSetup = {
  kinds: ['person', 'computer'],
  levels: ['medium', 'hard'],
  aim: 'sweep',
}
const people: BowlingSetup = {
  kinds: ['person', 'person'],
  levels: null,
  aim: 'step',
}

describe('the setup flow', () => {
  it('starts on the bowlers screen, seat 1 a person and the rest computers', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('bowlers')
    expect(DEFAULT_KINDS).toEqual([
      'person',
      'computer',
      'computer',
      'computer',
    ])
  })

  it('asks for difficulty only when a seat is a computer', () => {
    expect(stepFor({ ...withComputer, levels: null, aim: null })).toBe(
      'difficulty',
    )
    expect(stepFor({ ...people, aim: null })).toBe('aim')
  })

  it('reaches play once the aiming style is chosen', () => {
    expect(stepFor(withComputer)).toBe('play')
    expect(stepFor(people)).toBe('play')
  })

  it('steps back one screen at a time, skipping the absent difficulty', () => {
    expect(back(withComputer)).toEqual({ ...withComputer, aim: null })
    expect(back({ ...withComputer, aim: null })).toMatchObject({ levels: null })
    expect(back({ ...people, aim: null })).toMatchObject({ kinds: null })
    expect(back({ ...withComputer, levels: null, aim: null })).toMatchObject({
      kinds: null,
    })
    expect(back(EMPTY_SETUP)).toBeNull()
  })

  it('defaults to step aiming under reduced motion', () => {
    expect(defaultAim(false)).toBe('sweep')
    expect(defaultAim(true)).toBe('step')
  })

  it('names seats by kind and number', () => {
    expect(seatName('person', 0)).toBe('Bowler 1')
    expect(seatName('computer', 1)).toBe('Computer 2')
  })
})
