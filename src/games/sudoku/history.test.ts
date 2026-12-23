import { describe, expect, it } from 'vitest'
import { enter, erase, gameOf } from './game'
import { changeText } from './history'
import { parseGrid } from './puzzle'

const EMPTY = gameOf(parseGrid('.'.repeat(81)))
/** Row 2, column 3. */
const CELL = 11

describe('changeText', () => {
  it('says what was entered, replaced and erased, and where', () => {
    const five = enter(EMPTY, CELL, 5)
    const seven = enter(five, CELL, 7)
    expect(changeText(EMPTY, five, CELL)).toBe('5 at row 2, column 3')
    expect(changeText(five, seven, CELL)).toBe(
      '5 changed to 7 at row 2, column 3',
    )
    expect(changeText(seven, erase(seven, CELL), CELL)).toBe(
      'Erased 7 at row 2, column 3',
    )
  })
})
