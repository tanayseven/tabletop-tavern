import { describe, expect, it } from 'vitest'
import { HOLES, holesFor, parOf } from './course'
import {
  currentPlayer,
  drawOrder,
  honourOrder,
  MAX_STROKES,
  newGame,
  PICKUP_SCORE,
  results,
  step,
  strike,
  totalOf,
} from './game'
import { compass, kinds, position, putt } from './testing'

describe('the course', () => {
  it('has nine holes with a par of 26', () => {
    expect(HOLES).toHaveLength(9)
    expect(parOf(holesFor('full'))).toBe(26)
  })

  it('makes the quick round the first three holes, par 8', () => {
    expect(holesFor('quick')).toEqual([0, 1, 2])
    expect(parOf(holesFor('quick'))).toBe(8)
  })

  it('puts every tee and cup inside its square', () => {
    for (const hole of HOLES) {
      for (const p of [hole.tee, hole.cup]) {
        expect(p.x).toBeGreaterThan(0)
        expect(p.x).toBeLessThan(100)
        expect(p.y).toBeGreaterThan(0)
        expect(p.y).toBeLessThan(100)
      }
    }
  })
})

describe('newGame', () => {
  it('puts the first player on the first tee, stroke 1 to play', () => {
    const game = newGame({ players: 2, holes: [0, 1, 2] })
    expect(game.ball).toMatchObject(HOLES[0].tee)
    expect(game.strokes).toBe(0)
    expect(game.phase).toBe('aim')
    expect(game.scores).toEqual([
      [null, null, null],
      [null, null, null],
    ])
  })

  it('starts in the drawn order', () => {
    const game = newGame({ players: 3, holes: [0], order: [2, 0, 1] })
    expect(currentPlayer(game)).toBe(2)
  })
})

describe('drawOrder', () => {
  it('is a shuffle of every seat', () => {
    const order = drawOrder(4, () => 0.5)
    expect([...order].sort()).toEqual([0, 1, 2, 3])
  })

  it('follows the random source', () => {
    expect(drawOrder(3, () => 0)).toEqual([1, 2, 0])
    expect(drawOrder(3, () => 0.999)).toEqual([0, 1, 2])
  })
})

describe('striking', () => {
  it('counts one stroke and sets the ball rolling', () => {
    const game = strike(position(), compass(0), 0.4)
    expect(game.strokes).toBe(1)
    expect(game.phase).toBe('rolling')
  })

  it('cannot strike a ball that is still rolling', () => {
    const rolling = step(strike(position(), compass(0), 0.15)).game
    expect(strike(rolling, compass(90), 1)).toBe(rolling)
  })

  it('cannot strike once the round is over', () => {
    const over = { ...position(), phase: 'over' as const }
    expect(strike(over, 0, 1)).toBe(over)
  })

  it('stops a ball part-way and leaves the same player to play again', () => {
    const { game, events } = putt(position(), 0, 15)
    expect(kinds(events)).toEqual(['stopped'])
    expect(game.phase).toBe('aim')
    expect(game.strokes).toBe(1)
    expect(game.hole).toBe(0)
  })
})

describe('the clock', () => {
  it('moves on one frame per step whether or not the ball rolls', () => {
    const resting = position({ hole: 3 })
    expect(step(resting).game.frame).toBe(1)
    expect(step(step(resting).game).game.frame).toBe(2)
    // At rest, nothing but the frame changes: the gate keeps moving.
    expect(step(resting).game.ball).toEqual(resting.ball)
  })
})

describe('the cup and the hole in one', () => {
  it('holes a slow ball and moves on to the next tee', () => {
    const { game, events } = putt(
      position({ ball: [50, 32], strokes: 1 }),
      0,
      14,
    )
    expect(events[0]).toEqual({ kind: 'holed', player: 0, score: 2, hole: 0 })
    expect(game.scores[0][0]).toBe(2)
    expect(game.hole).toBe(1)
    expect(game.ball).toMatchObject(HOLES[1].tee)
  })

  it('scores a hole in one as 1', () => {
    const { game, events } = putt(position(), 0, 40)
    expect(events[0]).toMatchObject({ kind: 'holed', score: 1 })
    expect(game.scores[0][0]).toBe(1)
  })

  it('does not catch a fast ball', () => {
    const { game, events } = putt(
      position({ ball: [50, 32], strokes: 1 }),
      0,
      60,
    )
    expect(kinds(events)).toEqual(['stopped'])
    expect(game.strokes).toBe(2)
  })
})

describe('rulings', () => {
  it('costs one penalty stroke in the water and returns the ball', () => {
    const { game, events } = putt(position({ hole: 2 }), 0, 30)
    expect(kinds(events)).toEqual(['water'])
    // One stroke and one penalty: stroke 3 to play.
    expect(game.strokes).toBe(2)
    expect(game.ball).toMatchObject({ ...HOLES[2].tee, vx: 0, vy: 0 })
    expect(game.phase).toBe('aim')
  })

  it('returns a ball to where it was last struck, not the tee', () => {
    const from = position({ hole: 2, ball: [40, 70], strokes: 1 })
    const { game } = putt(from, 0, 30)
    expect(game.ball).toMatchObject({ x: 40, y: 70 })
  })

  it('moves a ball at rest against a wall, without penalty', () => {
    const { game, events } = putt(position({ ball: [58, 60] }), 90, 6)
    expect(kinds(events)).toEqual(['nudged', 'stopped'])
    expect(game.strokes).toBe(1)
    expect(game.ball.x).toBeLessThan(65 - 1.2 - 0.6)
  })

  it("moves a ball that stops in the gate's path out of it", () => {
    const { game, events } = putt(
      position({ hole: 3, ball: [50, 58], strokes: 1 }),
      0,
      8,
    )
    expect(kinds(events)).toEqual(['nudged', 'stopped'])
    expect(game.ball.y).toBeGreaterThan(50 + 1.5 + 1.2)
  })

  it('blocks the ball when the gate is across the gap', () => {
    const { game } = putt(
      position({ hole: 3, ball: [50, 62], strokes: 1, frame: 90 }),
      0,
      30,
    )
    expect(game.hole).toBe(3)
    expect(game.ball.y).toBeGreaterThan(50)
  })

  it('lets the ball through when the gap is open', () => {
    const { events } = putt(
      position({ hole: 3, ball: [50, 62], strokes: 1, frame: 0 }),
      0,
      30,
    )
    expect(events[0]).toMatchObject({ kind: 'holed', score: 2 })
  })
})

describe('the six-stroke limit', () => {
  it('picks the player up on 7 after six strokes without holing', () => {
    const { game, events } = putt(position({ strokes: 5 }), 0, 15)
    expect(kinds(events)).toEqual(['pickup', 'hole-end'])
    expect(game.scores[0][0]).toBe(PICKUP_SCORE)
    expect(game.hole).toBe(1)
  })

  it('ends the hole at 7 when a water penalty makes six', () => {
    const { game, events } = putt(position({ hole: 2, strokes: 4 }), 0, 30)
    expect(kinds(events)).toEqual(['water', 'pickup', 'hole-end'])
    expect(game.scores[0][2]).toBe(7)
  })

  it('scores 7, not 8, for a sixth stroke into the water', () => {
    const { game } = putt(position({ hole: 2, strokes: 5 }), 0, 30)
    expect(game.scores[0][2]).toBe(7)
  })

  it('scores 6 for holing out with the sixth stroke', () => {
    const { game, events } = putt(
      position({ ball: [50, 32], strokes: MAX_STROKES - 1 }),
      0,
      14,
    )
    expect(events[0]).toMatchObject({ kind: 'holed', score: 6 })
    expect(game.scores[0][0]).toBe(6)
  })
})

describe('order of play', () => {
  it('lets each player finish the hole before the next tees off', () => {
    const { game, events } = putt(
      position({ players: 2, ball: [50, 32], strokes: 1 }),
      0,
      14,
    )
    expect(kinds(events)).toEqual(['holed'])
    expect(game.hole).toBe(0)
    expect(currentPlayer(game)).toBe(1)
    expect(game.ball).toMatchObject(HOLES[0].tee)
    expect(game.strokes).toBe(0)
  })

  it('sends the lowest score on a hole off first on the next', () => {
    const { game } = putt(
      position({
        players: 2,
        scores: [[4], []],
        turn: 1,
        ball: [50, 32],
        strokes: 1,
      }),
      0,
      14,
    )
    expect(game.hole).toBe(1)
    expect(game.order).toEqual([1, 0])
  })

  it('keeps the previous order for equal scores', () => {
    const { game } = putt(
      position({
        players: 2,
        scores: [[2], []],
        turn: 1,
        ball: [50, 32],
        strokes: 1,
      }),
      0,
      14,
    )
    expect(game.order).toEqual([0, 1])
  })

  it('ranks by score and breaks ties by the order played', () => {
    const scores = [5, 3, 3, 2]
    expect(honourOrder([2, 1, 0, 3], (p) => scores[p])).toEqual([3, 2, 1, 0])
  })
})

describe('scoring and the end of the round', () => {
  const lastHole = (scores: (number | null)[][], players = 2) =>
    position({
      players,
      hole: 8,
      scores,
      turn: players - 1,
      // Last Orders' cup is at (50, 18): a soft putt from just below drops.
      ball: [50, 26],
      strokes: 1,
    })

  it('totals every finished hole', () => {
    const game = position({
      players: 2,
      scores: [
        [2, 4],
        [3, 3],
      ],
    })
    expect(totalOf(game, 0)).toBe(6)
    expect(totalOf(game, 1)).toBe(6)
  })

  it('ends when the last player finishes the last hole', () => {
    const full = [2, 3, 3, 2, 3, 3, 3, 3, 4]
    const { game, events } = putt(lastHole([full, full.slice(0, 8)]), 0, 14)
    expect(kinds(events)).toEqual(['holed', 'hole-end', 'over'])
    expect(game.phase).toBe('over')
  })

  it('names the lowest total the winner', () => {
    const { game } = putt(
      lastHole([
        [2, 3, 3, 2, 3, 3, 3, 3, 4],
        [2, 3, 3, 2, 3, 3, 3, 3],
      ]),
      0,
      14,
    )
    // Player 2 holes out in 2 for 24 against 26.
    expect(results(game)).toEqual({ totals: [26, 24], winners: [1] })
  })

  it('shares a tie for the lowest total', () => {
    const { game } = putt(
      lastHole([
        [2, 3, 3, 2, 3, 3, 3, 3, 2],
        [2, 3, 3, 2, 3, 3, 3, 3],
      ]),
      0,
      14,
    )
    expect(results(game).winners).toEqual([0, 1])
  })

  it('cannot be advanced once over', () => {
    const over = { ...position(), phase: 'over' as const }
    const { game, events } = step(over)
    expect(events).toEqual([])
    expect(game.phase).toBe('over')
  })
})
