import { describe, expect, it } from 'vitest'
import { draw, emptyGame, lineByName, type Game } from './game'
import { describeLine } from './history'

const play = (game: Game, ...names: string[]) =>
  names.reduce((at, name) => draw(at, lineByName(3, name)!), game)

describe('Dots and Boxes history', () => {
  it('names the line, and the boxes only when it takes some', () => {
    let game = play(emptyGame(3), 'A1-B1')
    expect(describeLine(game)).toBe('A1–B1')
    game = play(game, 'A1-A2', 'A2-B2', 'B1-B2')
    expect(describeLine(game)).toBe('B1–B2, took 1 box')
  })

  it('counts both boxes of a double', () => {
    const game = play(
      emptyGame(3),
      ...['A1-B1', 'A1-A2', 'A2-B2', 'B1-C1', 'C1-C2', 'B2-C2', 'B1-B2'],
    )
    expect(describeLine(game)).toBe('B1–B2, took 2 boxes')
  })
})
