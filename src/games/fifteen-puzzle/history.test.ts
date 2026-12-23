import { describe, expect, it } from 'vitest'
import { tap, type Game } from './game'
import { slideText } from './history'

const GAME: Game = {
  // Row by row, with the space in the second row's second column.
  tiles: [1, 2, 3, 4, 5, null, 7, 8, 9, 6, 11, 12, 13, 10, 14, 15],
  moves: 0,
  level: 'easy',
}

describe('slideText', () => {
  it('names the tiles that moved and which way', () => {
    const slide = (game: Game, index: number) =>
      slideText(game, tap(game, index))
    expect(slide(GAME, 4)).toBe('Slid 5 right')
    expect(slide(GAME, 1)).toBe('Slid 2 down')
    expect(slide(GAME, 7)).toBe('Slid 7 and 8 left')
    expect(slide(GAME, 13)).toBe('Slid 6 and 10 up')
    expect(slide(tap(GAME, 7), 4)).toBe('Slid 5, 7 and 8 right')
  })
})
