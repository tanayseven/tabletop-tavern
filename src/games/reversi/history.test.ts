import { describe, expect, it } from 'vitest'
import { gameOf, newGame, play, squareAt, type Cell, type Game } from './game'
import { changesBetween, type Change } from './history'

/** A board with only the named squares filled. */
function boardOf(dark: string, light: string): Cell[] {
  const board = Array<Cell>(64).fill(null)
  for (const name of dark.split(' ')) board[squareAt(name)] = 'dark'
  for (const name of light.split(' ')) board[squareAt(name)] = 'light'
  return board
}

function after(before: Game, square: string): Change[] {
  return changesBetween(before, play(before, squareAt(square)))
}

describe('reversi history', () => {
  it('names the square and counts the discs flipped', () => {
    expect(after(newGame(), 'd3')).toEqual([
      { side: 'dark', kind: 'move', text: 'd3, flips 1' },
    ])
  })

  it('logs a pass by the side that had no move', () => {
    // Light cannot move after c1, but Dark can still take the a-file.
    const before = gameOf(boardOf('a1 h1', 'b1 h2'), 'dark')
    const changes = after(before, 'c1')
    expect(changes).toEqual([
      { side: 'dark', kind: 'move', text: 'c1, flips 1' },
      { side: 'light', kind: 'move', text: 'Passes, no legal move' },
    ])
  })

  it('gives the winner and the score', () => {
    const before = gameOf(boardOf('a1', 'b1'), 'dark')
    expect(after(before, 'c1').at(-1)).toEqual({
      side: null,
      kind: 'result',
      text: 'Dark wins, 3 to 0',
    })
  })

  it('says nothing about a refused square', () => {
    expect(after(newGame(), 'a1')).toEqual([])
  })
})
