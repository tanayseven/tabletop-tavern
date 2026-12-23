import { describe, expect, it } from 'vitest'
import { bowl, newGame, type Game } from './game'
import { changesBetween, type Change } from './history'
import { ALL_PINS, type PinId } from './lane'
import { newLane, tick, type Lane } from './turn'

/** Both sides of the tick on which a ball leaves `leave` standing. */
function result(game: Game, leave: readonly PinId[], gutter = false) {
  const lane = newLane(['Bowler 1', 'Bowler 2'], [false, false])
  const { game: next, delivery } = bowl(game, leave)
  const before: Lane = { ...lane, game, phase: 'rolling' }
  const after: Lane = {
    ...lane,
    game: next,
    phase: 'result',
    last: { ...delivery, gutter },
  }
  return { before, after, next }
}

function played(...leaves: (readonly PinId[])[]): Change[] {
  let game = newGame(['Bowler 1', 'Bowler 2'])
  return leaves.flatMap((leave) => {
    const { before, after, next } = result(game, leave)
    game = next
    return changesBetween(before, after)
  })
}

describe('Bowling history', () => {
  it('logs each ball for its bowler, even as the turn passes', () => {
    expect(played([7, 10], [10], [], [1, 2, 3], [])).toEqual([
      {
        bowler: 0,
        kind: 'move',
        text: 'Frame 1: 8 down, 7, 10 standing (split)',
      },
      { bowler: 0, kind: 'move', text: 'Frame 1: 1 down, 10 standing' },
      { bowler: 1, kind: 'move', text: 'Frame 1: strike' },
      { bowler: 0, kind: 'move', text: 'Frame 2: 7 down, 1, 2, 3 standing' },
      { bowler: 0, kind: 'move', text: 'Frame 2: spare, the last 3' },
    ])
  })

  it('tells a gutter ball from a miss, and names the ball in the tenth', () => {
    const tenth: Game = { ...newGame(['Bowler 1']), frame: 9 }
    const gutter = result(tenth, ALL_PINS, true)
    expect(changesBetween(gutter.before, gutter.after)[0].text).toBe(
      'Frame 10, ball 1: gutter ball',
    )
    const miss = result(gutter.next, ALL_PINS)
    expect(changesBetween(miss.before, miss.after)[0].text).toBe(
      'Frame 10, ball 2: missed',
    )
  })

  it('ends with the final score, once', () => {
    const { after } = result(
      { ...newGame(['Bowler 1']), frame: 9, ball: 1 },
      [1],
    )
    let lane = after
    const lines: Change[] = []
    for (let i = 0; i < 500; i++) {
      const before = lane
      lane = tick(before, () => 0.5)
      lines.push(...changesBetween(before, lane))
    }
    expect(lines).toEqual([
      {
        bowler: null,
        kind: 'result',
        text: expect.stringMatching(/^Final score \d+$/),
      },
    ])
  })
})
