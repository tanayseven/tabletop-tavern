import { describe, expect, it } from 'vitest'
import {
  back,
  choosePlayers,
  EMPTY_SETUP,
  hasComputer,
  stepFor,
  type GolfSetup,
} from './setup'

const withKinds = (
  kinds: GolfSetup['kinds'],
  extra: Partial<GolfSetup> = {},
): GolfSetup => ({
  ...EMPTY_SETUP,
  players: kinds?.length ?? null,
  kinds,
  ...extra,
})

describe('stepFor', () => {
  it('starts by asking how many players', () => {
    expect(stepFor(EMPTY_SETUP)).toBe('players')
  })

  it('skips the seat and difficulty screens for one player', () => {
    const solo = choosePlayers(EMPTY_SETUP, 1)
    expect(solo.kinds).toEqual(['person'])
    expect(stepFor(solo)).toBe('course')
  })

  it('asks who plays each seat for two or more', () => {
    expect(stepFor(choosePlayers(EMPTY_SETUP, 3))).toBe('seats')
  })

  it('asks for a difficulty only when a seat is the computer', () => {
    expect(stepFor(withKinds(['person', 'computer']))).toBe('difficulty')
    expect(stepFor(withKinds(['person', 'person']))).toBe('course')
  })

  it('shows the drawn order before play begins', () => {
    const drawn = withKinds(['person', 'person'], {
      course: 'quick',
      order: [1, 0],
    })
    expect(stepFor(drawn)).toBe('order')
    expect(stepFor({ ...drawn, started: true })).toBe('play')
  })
})

describe('hasComputer', () => {
  it('is true when any seat is the computer', () => {
    expect(hasComputer(withKinds(['person', 'person', 'computer']))).toBe(true)
    expect(hasComputer(withKinds(['person']))).toBe(false)
  })
})

describe('back', () => {
  it('leaves for the menu from the first screen', () => {
    expect(back(EMPTY_SETUP)).toBeNull()
  })

  it('steps back one screen at a time', () => {
    const seats = choosePlayers(EMPTY_SETUP, 2)
    expect(stepFor(back(seats)!)).toBe('players')

    const difficulty = withKinds(['person', 'computer'])
    expect(stepFor(back(difficulty)!)).toBe('seats')

    const course = withKinds(['person', 'computer'], { difficulty: 'easy' })
    expect(stepFor(back(course)!)).toBe('difficulty')
  })

  it('returns a hot-seat game from the course to the seats', () => {
    expect(stepFor(back(withKinds(['person', 'person']))!)).toBe('seats')
  })

  it('returns a solo game from the course to the player count', () => {
    expect(stepFor(back(choosePlayers(EMPTY_SETUP, 1))!)).toBe('players')
  })

  it('discards the draw when stepping back from the order', () => {
    const drawn = withKinds(['person', 'person'], {
      course: 'full',
      order: [1, 0],
    })
    const previous = back(drawn)!
    expect(stepFor(previous)).toBe('course')
    expect(previous.order).toBeNull()
  })
})
