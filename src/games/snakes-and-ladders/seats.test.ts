import { describe, expect, it } from 'vitest'
import { NAMED_LAYOUTS, randomLayout } from './layouts'
import {
  back,
  chooseCount,
  confirmSeats,
  difficultyNote,
  emptySetup,
  PLAYER_COUNTS,
  plainOptions,
  rulesFor,
  setOptions,
  start,
  stepFor,
  toggleSeat,
  type Setup,
} from './seats'

function ready(count = 2): Setup {
  return confirmSeats(chooseCount(emptySetup(), count))
}

describe('setup flow', () => {
  it('runs players, seats, rules, play', () => {
    let setup = emptySetup()
    expect(stepFor(setup)).toBe('players')
    setup = chooseCount(setup, 3)
    expect(stepFor(setup)).toBe('seats')
    setup = confirmSeats(setup)
    expect(stepFor(setup)).toBe('rules')
    setup = start(setup)
    expect(stepFor(setup)).toBe('play')
  })

  it('offers two, three or four players', () => {
    expect(PLAYER_COUNTS).toEqual([2, 3, 4])
    const setup = emptySetup()
    expect(chooseCount(setup, 1)).toBe(setup)
    expect(chooseCount(setup, 5)).toBe(setup)
  })

  it('steps back one screen at a time, then to the menu', () => {
    let setup: Setup | null = ready(3)
    setup = back(setup)
    expect(setup && stepFor(setup)).toBe('seats')
    setup = back(setup!)
    expect(setup && stepFor(setup)).toBe('players')
    expect(back(setup!)).toBeNull()
  })
})

describe('seats', () => {
  it('keeps Player 1 a person', () => {
    const setup = chooseCount(emptySetup(), 4)
    expect(setup.kinds[0]).toBe('person')
    expect(toggleSeat(setup, 0)).toBe(setup)
  })

  it('lets any other seat be a person or the computer', () => {
    let setup = chooseCount(emptySetup(), 4)
    expect(setup.kinds).toEqual(['person', 'computer', 'computer', 'computer'])
    setup = toggleSeat(setup, 2)
    expect(setup.kinds).toEqual(['person', 'computer', 'person', 'computer'])
    setup = toggleSeat(setup, 2)
    expect(setup.kinds[2]).toBe('computer')
  })

  it('has one seat per player', () => {
    expect(chooseCount(emptySetup(), 2).kinds).toHaveLength(2)
    // Coming back to fewer players drops the extra seats.
    const four = toggleSeat(chooseCount(emptySetup(), 4), 1)
    const two = chooseCount(four, 2)
    expect(two.kinds).toEqual(['person', 'person'])
  })
})

describe('board and rules', () => {
  it("starts every option at the plain game's setting", () => {
    expect(emptySetup(5).options).toEqual(plainOptions(5))
    const r = rulesFor(emptySetup().options)
    expect(r).toEqual({
      layout: NAMED_LAYOUTS.classic,
      overshoot: 'bounce',
      sixAgain: false,
      sendBack: false,
      playOn: false,
      chooseDie: false,
    })
  })

  it('builds the random layout from the seed', () => {
    const setup = setOptions(ready(), { layout: 'random', seed: 4321 })
    expect(rulesFor(setup.options).layout).toEqual(randomLayout(4321))
  })

  it('refuses a seed out of range', () => {
    const setup = ready()
    expect(setOptions(setup, { seed: 0 })).toBe(setup)
    expect(setOptions(setup, { seed: 1_000_000 })).toBe(setup)
    expect(setOptions(setup, { seed: 1.5 })).toBe(setup)
  })

  it('makes difficulty unavailable without "choose your die", and says why', () => {
    const setup = ready()
    expect(difficultyNote(setup)).toMatch(/only applies when players choose/)
    expect(difficultyNote(setOptions(setup, { chooseDie: true }))).toBeNull()
  })

  it('makes difficulty unavailable when no seat is the computer', () => {
    const people = setOptions(toggleSeat(ready(), 1), { chooseDie: true })
    expect(difficultyNote(people)).toBe('No seat is the computer.')
  })
})
