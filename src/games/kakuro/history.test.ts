import { describe, expect, it } from 'vitest'
import { FALLBACKS } from './fixtures'
import { enter, erase, newGame } from './game'
import { changeText } from './history'
import { parsePuzzle } from './puzzle'

const EMPTY = newGame(parsePuzzle(FALLBACKS.easy[0]))
/** Row 2, column 5 of a board six wide. */
const SQUARE = 10

describe('changeText', () => {
  it('says what was entered, replaced and erased, and where', () => {
    const five = enter(EMPTY, SQUARE, 5)
    const seven = enter(five, SQUARE, 7)
    expect(changeText(EMPTY, five, SQUARE)).toBe('5 at row 2, column 5')
    expect(changeText(five, seven, SQUARE)).toBe(
      '5 changed to 7 at row 2, column 5',
    )
    expect(changeText(seven, erase(seven, SQUARE), SQUARE)).toBe(
      'Erased 7 at row 2, column 5',
    )
  })
})
