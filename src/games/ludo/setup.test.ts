import { describe, expect, it } from 'vitest'
import {
  activeSeats,
  back,
  EMPTY_SETUP,
  hasComputer,
  stepFor,
  type LudoSetup,
} from './setup'

const opening = { first: 0 as const, rounds: [[{ seat: 0 as const, roll: 6 }]] }
const people: LudoSetup = {
  ...EMPTY_SETUP,
  players: 2,
  kinds: ['person', 'person', 'person', 'person'],
}
const withComputer: LudoSetup = {
  ...EMPTY_SETUP,
  players: 2,
  kinds: ['person', 'person', 'computer', 'person'],
}

describe('stepFor', () => {
  it('walks players, seats, difficulty, opening, play', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('players')
    expect(stepFor({ ...EMPTY_SETUP, players: 3 })).toBe('seats')
    expect(stepFor(withComputer)).toBe('difficulty')
    expect(stepFor({ ...withComputer, difficulty: 'hard' })).toBe('opening')
    expect(
      stepFor({ ...withComputer, difficulty: 'hard', opening, started: true }),
    ).toBe('play')
  })

  it('skips difficulty when every seat in play is a person', () => {
    expect(stepFor(people)).toBe('opening')
  })

  it('ignores a computer in a corner that is not in play', () => {
    const idle: LudoSetup = {
      ...people,
      kinds: ['person', 'computer', 'person', 'computer'],
    }
    expect(hasComputer(idle)).toBe(false)
    expect(stepFor(idle)).toBe('opening')
  })
})

describe('activeSeats', () => {
  it('seats two players in opposite corners and three with one empty', () => {
    expect(activeSeats({ ...EMPTY_SETUP, players: 2 })).toEqual([0, 2])
    expect(activeSeats({ ...EMPTY_SETUP, players: 3 })).toEqual([0, 1, 2])
    expect(activeSeats({ ...EMPTY_SETUP, players: 4 })).toEqual([0, 1, 2, 3])
  })
})

describe('back', () => {
  it('leaves for the menu from the first screen', () => {
    expect(back(EMPTY_SETUP)).toBeNull()
  })

  it('steps back one screen at a time', () => {
    expect(stepFor(back({ ...EMPTY_SETUP, players: 2 })!)).toBe('players')
    expect(stepFor(back(withComputer)!)).toBe('seats')
    expect(stepFor(back({ ...withComputer, difficulty: 'easy' })!)).toBe(
      'difficulty',
    )
  })

  it('returns to seats from the opening roll when there is no difficulty', () => {
    expect(stepFor(back(people)!)).toBe('seats')
  })

  it('clears a shown opening roll so it is rolled afresh', () => {
    const shown = back({ ...people, opening })!
    expect(shown.opening).toBeNull()
    expect(stepFor(shown)).toBe('opening')
  })
})
