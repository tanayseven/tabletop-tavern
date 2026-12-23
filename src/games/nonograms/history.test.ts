import { describe, expect, it } from 'vitest'
import { mark, newGame } from './game'
import { markText } from './history'
import { REFERENCE_PUZZLE } from './puzzle'

describe('markText', () => {
  it('names the mark a cell now has, and where it is', () => {
    const shaded = mark(newGame(REFERENCE_PUZZLE), 7, 'shade')
    const crossed = mark(shaded, 7, 'cross')
    expect(markText(shaded, 7)).toBe('Shaded row 2, column 3')
    expect(markText(crossed, 7)).toBe('Crossed row 2, column 3')
    expect(markText(mark(crossed, 7, 'cross'), 7)).toBe(
      'Cleared row 2, column 3',
    )
  })
})
