import { describe, expect, it } from 'vitest'
import { emptyGame, parsePoint, play } from './game'
import { changesBetween } from './history'

function lastOf(points: string) {
  let before = emptyGame()
  let after = before
  for (const point of points.split(' ')) {
    before = after
    after = play(before, parsePoint(point))
  }
  return changesBetween(before, after)
}

describe('gomoku history', () => {
  it('names the point', () => {
    expect(lastOf('H8')).toEqual([{ side: 'black', kind: 'move', text: 'H8' }])
    expect(lastOf('H8 J9')).toEqual([
      { side: 'white', kind: 'move', text: 'J9' },
    ])
  })

  it('adds the result', () => {
    expect(lastOf('F8 F10 G8 H10 H8 K10 I8 M10 J8').at(-1)).toEqual({
      side: null,
      kind: 'result',
      text: 'Black wins, five in a row',
    })
  })

  it('says nothing about a taken point', () => {
    expect(lastOf('H8 H8')).toEqual([])
  })
})
