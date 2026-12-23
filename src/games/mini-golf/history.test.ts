import { describe, expect, it } from 'vitest'
import { newGame, type Game, type GameEvent } from './game'
import { changesFrom, holeText } from './history'

const name = (player: number) => `Player ${player + 1}`
const game: Game = {
  ...newGame({ players: 2, holes: [0, 1] }),
  strokes: 3,
  phase: 'rolling',
}
const lines = (events: GameEvent[], after = game) =>
  changesFrom(game, after, events, name).map((c) => c.text)

describe('Mini Golf history', () => {
  it('opens a hole with its name and par', () => {
    expect(holeText(game)).toBe('Hole 1, Straight Lane, par 2')
  })

  it('logs how each stroke ended', () => {
    expect(
      changesFrom(game, game, [{ kind: 'stopped', player: 1 }], name),
    ).toEqual([{ player: 1, kind: 'move', text: 'Stroke 3: missed the cup' }])
    expect(lines([{ kind: 'water', player: 0 }])).toEqual([
      'Stroke 3: in the water, one penalty stroke',
    ])
    expect(lines([{ kind: 'holed', player: 0, score: 3, hole: 0 }])).toEqual([
      'Holed out in 3, 1 over par',
    ])
    expect(lines([{ kind: 'holed', player: 0, score: 1, hole: 0 }])).toEqual([
      'Hole in one, 1 under par',
    ])
  })

  it('logs a pickup with the score it costs', () => {
    const after: Game = {
      ...game,
      scores: [
        [7, null],
        [null, null],
      ],
    }
    expect(lines([{ kind: 'pickup', player: 0, hole: 0 }], after)).toEqual([
      'Picked up after 6 strokes, scores 7',
    ])
  })

  it('marks the next hole, and the result instead after the last', () => {
    const next: Game = { ...game, hole: 1, phase: 'aim' }
    expect(lines([{ kind: 'hole-end', hole: 0 }], next)).toEqual([
      'Hole 2, Dog-leg, par 3',
    ])
    const over: Game = {
      ...game,
      hole: 1,
      phase: 'over',
      scores: [
        [2, 3],
        [4, 3],
      ],
    }
    const events: GameEvent[] = [
      { kind: 'hole-end', hole: 1 },
      { kind: 'over' },
    ]
    expect(changesFrom(game, over, events, name)).toEqual([
      {
        player: null,
        kind: 'result',
        text: "Player 1 wins with 5 strokes, par, against Player 2's 7",
      },
    ])
  })

  it('ignores a ball nudged off a wall', () => {
    expect(lines([{ kind: 'nudged', player: 0 }])).toEqual([])
  })
})
