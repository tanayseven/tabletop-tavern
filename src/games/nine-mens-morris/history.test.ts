import { describe, expect, it } from 'vitest'
import { gameOf, move, newGame, place, pointOf, remove } from './game'
import { describeAction } from './history'

const at = pointOf

describe("Nine Men's Morris history", () => {
  it('names the point a piece is placed on', () => {
    const before = newGame()
    expect(describeAction(before, place(before, at('a7')))).toBe('Placed on a7')
  })

  it('says when a mill closes, and what is then removed', () => {
    const before = gameOf({
      light: ['a7', 'd7'],
      dark: ['b4', 'c4'],
      hand: { light: 3, dark: 3 },
    })
    const closed = place(before, at('g7'))
    expect(describeAction(before, closed)).toBe('Placed on g7, closing a mill')
    expect(describeAction(closed, remove(closed, at('b4')))).toBe('Removed b4')
  })

  it('tells a move along a line from flying', () => {
    const dark = ['b4', 'c4', 'f4', 'g1']
    const walking = gameOf({ light: ['a7', 'b6', 'd5', 'e4'], dark })
    expect(describeAction(walking, move(walking, at('a7'), at('d7')))).toBe(
      'a7–d7',
    )
    const flying = gameOf({ light: ['a7', 'b6', 'd5'], dark })
    expect(describeAction(flying, move(flying, at('a7'), at('d1')))).toBe(
      'Flew a7–d1',
    )
  })
})
