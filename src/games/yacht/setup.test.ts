import { describe, expect, it } from 'vitest'
import {
  back,
  EMPTY_SETUP,
  hasComputer,
  seatName,
  seats,
  stepFor,
  type YachtSetup,
} from './setup'

const people: YachtSetup = {
  ...EMPTY_SETUP,
  players: 2,
  kinds: ['person', 'person', 'computer', 'computer'],
}
const withComputer: YachtSetup = {
  ...EMPTY_SETUP,
  players: 2,
  kinds: ['person', 'computer', 'person', 'person'],
}

describe('stepFor', () => {
  it('walks players, seats, difficulty, play', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('players')
    expect(stepFor({ ...EMPTY_SETUP, players: 3 })).toBe('seats')
    expect(stepFor(withComputer)).toBe('difficulty')
    expect(stepFor({ ...withComputer, difficulty: 'hard' })).toBe('play')
  })

  it('skips difficulty when every seat in play is a person', () => {
    // Seats 3 and 4 are the computer, but only two players are in play.
    expect(hasComputer(people)).toBe(false)
    expect(stepFor(people)).toBe('play')
  })
})

describe('back', () => {
  it('steps back one screen at a time, then leaves for the menu', () => {
    const playing = { ...withComputer, difficulty: 'easy' as const }
    expect(back(playing)).toEqual(withComputer)
    expect(back(withComputer)).toEqual({ ...withComputer, kinds: null })
    expect(back({ ...EMPTY_SETUP, players: 2 })).toEqual(EMPTY_SETUP)
    expect(back(EMPTY_SETUP)).toBeNull()
  })

  it('returns to the seats when there was no difficulty screen', () => {
    expect(stepFor(back(people)!)).toBe('seats')
  })
})

describe('seats', () => {
  it('numbers the seats in play and names them by kind', () => {
    expect(seats(withComputer)).toEqual([0, 1])
    expect(seatName(withComputer, 0)).toBe('Player 1')
    expect(seatName(withComputer, 1)).toBe('Computer 2')
  })
})
