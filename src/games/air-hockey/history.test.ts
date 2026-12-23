import { describe, expect, it } from 'vitest'
import { newGame } from './game'
import { changesFrom } from './history'

const wins = (side: number) => `Player ${side + 1} wins`

describe('Air Hockey history', () => {
  it('logs a goal with the score, bottom side first', () => {
    const game = { ...newGame(), score: [1, 2] as const }
    const events = [
      { type: 'goal', scorer: 1 },
      { type: 'serve', side: 0 },
    ] as const
    expect(changesFrom(game, events, wins)).toEqual([
      { side: 1, kind: 'move', text: 'Goal, 1–2' },
    ])
  })

  it('logs a foul against whoever held the puck', () => {
    const events = [{ type: 'foul', side: 0 }] as const
    expect(changesFrom(newGame(), events, wins)).toEqual([
      { side: 0, kind: 'move', text: 'Seven-second foul, the serve is lost' },
    ])
  })

  it('ends with the result, the winner’s goals first', () => {
    const game = { ...newGame(), score: [4, 7] as const }
    const events = [
      { type: 'goal', scorer: 1 },
      { type: 'win', side: 1 },
    ] as const
    expect(changesFrom(game, events, wins).at(-1)).toEqual({
      side: null,
      kind: 'result',
      text: 'Player 2 wins 7–4',
    })
  })

  it('leaves out ordinary play', () => {
    expect(changesFrom(newGame(), [{ type: 'live' }], wins)).toEqual([])
  })
})
