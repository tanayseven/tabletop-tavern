import { describe, expect, it } from 'vitest'
import { newGame, replay } from './game'
import { describePair } from './history'

const layout = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]

describe('Memory Match history', () => {
  it('names the faces of the pair turned, and not where they lie', () => {
    const game = newGame(layout, 2)
    expect(describePair(replay(game, [0, 1]))).toBe('Found a pair of Stars')
    expect(describePair(replay(game, [0, 2]))).toBe('Star and Moon: no match')
  })
})
