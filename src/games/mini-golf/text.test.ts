import { describe, expect, it } from 'vitest'
import { eventText, playerName, resultText, turnText, vsPar } from './text'
import { position } from './testing'

const name = (p: number) => playerName(p, null)

describe('names', () => {
  it('marks a computer seat', () => {
    expect(playerName(0, ['person', 'computer'])).toBe('Player 1')
    expect(playerName(1, ['person', 'computer'])).toBe('Player 2 (computer)')
  })
})

describe('vsPar', () => {
  it('says a score against par in words', () => {
    expect(vsPar(0)).toBe('par')
    expect(vsPar(-1)).toBe('1 under par')
    expect(vsPar(2)).toBe('2 over par')
  })
})

describe('eventText', () => {
  const game = position()

  it('announces a hole in one', () => {
    expect(
      eventText(game, { kind: 'holed', player: 0, score: 1, hole: 0 }, name),
    ).toBe('Hole in one! Player 1 holes out in 1, 1 under par.')
  })

  it('says how a hole went against par', () => {
    expect(
      eventText(game, { kind: 'holed', player: 0, score: 6, hole: 0 }, name),
    ).toBe('Player 1 holes out in 6, 4 over par.')
  })

  it('describes each ruling', () => {
    expect(eventText(game, { kind: 'water', player: 0 }, name)).toMatch(
      /in the water: one penalty stroke/,
    )
    expect(eventText(game, { kind: 'pickup', player: 0, hole: 0 }, name)).toBe(
      'Player 1 picks up after six strokes and scores 7.',
    )
    expect(eventText(game, { kind: 'nudged', player: 0 }, name)).toBe(
      'Ball moved off the wall, no penalty.',
    )
  })

  it('says nothing for a ball that simply stops', () => {
    expect(eventText(game, { kind: 'stopped', player: 0 }, name)).toBeNull()
  })
})

describe('turnText', () => {
  it('names the hole, the player and the stroke', () => {
    expect(turnText(position({ hole: 2, strokes: 2 }), name)).toBe(
      'Hole 3 of 9, Water Crossing (par 3). Player 1 to play, stroke 3.',
    )
  })
})

describe('resultText', () => {
  const done = (scores: number[][]) => ({
    ...position({ players: scores.length, scores }),
    phase: 'over' as const,
  })

  it('names the lowest total the winner', () => {
    expect(
      resultText(
        done([
          [2, 3],
          [2, 2],
        ]),
        name,
      ),
    ).toBe("Player 2 wins with 4 strokes, 1 under par, against Player 1's 5.")
  })

  it('shares a tie for the lowest total', () => {
    expect(
      resultText(
        done([
          [2, 3],
          [3, 2],
          [4, 4],
        ]),
        name,
      ),
    ).toBe('Player 1 and Player 2 share the win on 5 strokes.')
  })

  it('gives a solo round its total against par, with no winner', () => {
    expect(resultText(done([[2, 2, 3]]), name)).toBe(
      'Round complete: 7 strokes, 1 under par.',
    )
  })
})
