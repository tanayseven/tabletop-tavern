import { describe, expect, it } from 'vitest'
import { newGame, play, replay, type Game } from './game'
import { describeSowing, describeSweep } from './history'

const last = (game: Game) => game.lastMove!

describe('Mancala history', () => {
  it('names the pit, the seeds and what the last one earned', () => {
    expect(describeSowing(last(replay([0])))).toBe('Pit 1, 4 seeds')
    expect(describeSowing(last(replay([2])))).toBe(
      'Pit 3, 4 seeds: another turn',
    )
    const holes = [1, 0, 0, 0, 0, 2, 3, 0, 0, 0, 0, 5, 1, 3]
    const captured = play({ ...newGame(), holes }, 0)
    expect(describeSowing(last(captured))).toBe('Pit 1, 1 seed: captured 6')
    expect(describeSweep(last(captured))).toBeNull()
  })

  it('says where the last seeds go when a row runs out', () => {
    const holes = [0, 0, 0, 0, 0, 1, 20, 2, 1, 0, 0, 0, 0, 24]
    const ended = play({ ...newGame(), holes }, 5)
    expect(describeSowing(last(ended))).toBe('Pit 6, 1 seed')
    expect(describeSweep(last(ended))).toBe(
      'Bottom row is empty: last 3 seeds to the top store',
    )
  })
})
