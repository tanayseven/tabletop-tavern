import { describe, expect, it } from 'vitest'
import { enter, erase, newGame } from './game'
import { changeText } from './history'

const EMPTY = newGame(Array(36).fill(null))
/** Row 2, column 3 of a board six wide. */
const CELL = 8

describe('changeText', () => {
  it('says what was entered, replaced and erased, and where', () => {
    const five = enter(EMPTY, CELL, 5)
    const six = enter(five, CELL, 6)
    expect(changeText(EMPTY, five, CELL)).toBe('5 at row 2, column 3')
    expect(changeText(five, six, CELL)).toBe(
      '5 changed to 6 at row 2, column 3',
    )
    expect(changeText(six, erase(six, CELL), CELL)).toBe(
      'Erased 6 at row 2, column 3',
    )
  })
})
