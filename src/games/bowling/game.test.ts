import { describe, expect, it } from 'vitest'
import {
  bowl,
  isSplit,
  newGame,
  outcome,
  scoreSheet,
  totalOf,
  type Delivery,
  type Game,
} from './game'
import type { PinId } from './lane'

/**
 * Pins fall in this order when a test asks for a count, back corners first and
 * the head pin late, so short counts never leave a split by accident.
 */
const KNOCK_ORDER: PinId[] = [10, 7, 6, 4, 9, 8, 3, 2, 1, 5]

function leaveAfter(game: Game, count: number): PinId[] {
  const knocked = KNOCK_ORDER.filter((id) => game.standing.includes(id)).slice(
    0,
    count,
  )
  return game.standing.filter((id) => !knocked.includes(id))
}

/** Bowls each count in turn, through the same frame rules as a real game. */
function play(game: Game, ...counts: number[]): { game: Game; last: Delivery } {
  let last: Delivery | null = null
  for (const count of counts) {
    const next = bowl(game, leaveAfter(game, count))
    game = next.game
    last = next.delivery
  }
  return { game, last: last! }
}

const solo = () => newGame(['Bowler 1'])
const duo = () => newGame(['Bowler 1', 'Bowler 2'])
const OPEN_9 = Array.from({ length: 9 }, () => [3, 4]).flat()

function sheet(game: Game, seat = 0) {
  return scoreSheet(game.bowlers[seat])
}

describe('splits', () => {
  it.each([
    [[7, 10]],
    [[3, 10]],
    [[4, 6]],
    [[7, 9]],
    [[5, 6]], // with the 3 down
    [[4, 7, 10]],
  ] as PinId[][][])('%j is a split', (leave) => {
    expect(isSplit(leave)).toBe(true)
  })

  it.each([
    [[2, 8]], // one directly behind the other
    [[1, 7, 10]], // head pin standing
    [[10]], // one pin
    [[6, 10]],
    [[2, 4, 5, 8]],
    [[3, 5, 6, 9]],
  ] as PinId[][][])('%j is not a split', (leave) => {
    expect(isSplit(leave)).toBe(false)
  })

  it('marks a split only on a first ball at a full rack', () => {
    const first = bowl(solo(), [7, 10])
    expect(first.delivery.split).toBe(true)
    // The second ball, at the 7 and 10, knocks one over: no split now.
    const second = bowl(first.game, [10])
    expect(second.delivery.split).toBe(false)
  })

  it('keeps the ring after the split is converted', () => {
    const first = bowl(solo(), [7, 10])
    const second = bowl(first.game, [])
    expect(second.delivery.spare).toBe(true)
    expect(sheet(second.game)[0].marks).toEqual([
      { text: '8', split: true },
      { text: '/', split: false },
    ])
  })
})

describe('scoring', () => {
  it('scores an open frame as its pins', () => {
    const { game } = play(solo(), 3, 4)
    expect(sheet(game)[0]).toEqual({
      marks: [
        { text: '3', split: false },
        { text: '4', split: false },
      ],
      total: 7,
    })
  })

  it("waits for two more balls before a strike's total", () => {
    const { game } = play(solo(), 10)
    expect(sheet(game)[0].marks.map((m) => m.text)).toEqual(['X'])
    expect(sheet(game)[0].total).toBeNull()
    expect(sheet(play(solo(), 10, 3).game)[0].total).toBeNull()
  })

  it('scores a spare as 10 plus the next ball', () => {
    const before = play(solo(), 7, 3).game
    expect(sheet(before)[0].total).toBeNull()
    const { game } = play(solo(), 7, 3, 10)
    expect(sheet(game)[0].total).toBe(20)
    expect(sheet(game)[1].total).toBeNull()
  })

  it('scores a strike as 10 plus the next two balls', () => {
    const { game } = play(solo(), 10, 3, 0)
    expect(sheet(game)[0].total).toBe(13)
    expect(sheet(game)[1].total).toBe(16)
    expect(sheet(game)[1].marks.map((m) => m.text)).toEqual(['3', '-'])
  })

  it('makes 30 in the first frame from three strikes', () => {
    const { game } = play(solo(), 10, 10, 10)
    expect(sheet(game).map((f) => f.total)).toEqual([
      30,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ])
  })

  it('makes 300 from twelve strikes', () => {
    const { game } = play(solo(), ...Array<number>(12).fill(10))
    expect(game.over).toBe(true)
    expect(totalOf(game.bowlers[0])).toBe(300)
    expect(sheet(game)[9].marks.map((m) => m.text)).toEqual(['X', 'X', 'X'])
  })

  it('makes 0 from twenty misses', () => {
    const { game } = play(solo(), ...Array<number>(20).fill(0))
    expect(game.over).toBe(true)
    expect(sheet(game).every((f) => f.total === 0)).toBe(true)
    expect(sheet(game)[3].marks.map((m) => m.text)).toEqual(['-', '-'])
  })

  it('leaves later totals blank while an earlier one is unknown', () => {
    const { game } = play(solo(), 10, 3, 4)
    expect(
      sheet(game)
        .slice(0, 2)
        .map((f) => f.total),
    ).toEqual([17, 24])
    const pending = play(solo(), 7, 3).game
    expect(sheet(pending)[1].total).toBeNull()
  })
})

describe('the tenth frame', () => {
  it('earns two more balls on fresh racks for a strike', () => {
    const { game } = play(solo(), ...OPEN_9, 10)
    expect(game.over).toBe(false)
    expect(game.frame).toBe(9)
    expect(game.ball).toBe(1)
    expect(game.standing).toHaveLength(10)

    const after = play(game, 10)
    expect(after.game.ball).toBe(2)
    expect(after.game.standing).toHaveLength(10)
  })

  it('rolls the third ball at what the second left after a strike', () => {
    const { game } = play(solo(), ...OPEN_9, 10, 7)
    expect(game.ball).toBe(2)
    expect(game.standing).toHaveLength(3)
    const { game: end, last } = play(game, 3)
    expect(last.spare).toBe(true)
    expect(end.over).toBe(true)
    expect(sheet(end)[9].marks.map((m) => m.text)).toEqual(['X', '7', '/'])
    expect(sheet(end)[9].total).toBe(63 + 20)
  })

  it('earns one more ball for a spare', () => {
    const { game, last } = play(solo(), ...OPEN_9, 7, 3)
    expect(last.spare).toBe(true)
    expect(game.over).toBe(false)
    expect(game.ball).toBe(2)
    expect(game.standing).toHaveLength(10)
    const end = play(game, 10).game
    expect(end.over).toBe(true)
    expect(sheet(end)[9].marks.map((m) => m.text)).toEqual(['7', '/', 'X'])
    expect(totalOf(end.bowlers[0])).toBe(63 + 20)
  })

  it('ends the game after an open tenth', () => {
    const { game } = play(solo(), ...OPEN_9, 7, 0)
    expect(game.over).toBe(true)
    expect(totalOf(game.bowlers[0])).toBe(70)
  })

  it('shows a dash then a spare as - /', () => {
    const { game } = play(solo(), ...OPEN_9, 0, 10, 5)
    expect(sheet(game)[9].marks.map((m) => m.text)).toEqual(['-', '/', '5'])
  })

  it('shows a strike then a miss then a strike as X - /', () => {
    const { game } = play(solo(), ...OPEN_9, 10, 0, 10)
    expect(sheet(game)[9].marks.map((m) => m.text)).toEqual(['X', '-', '/'])
  })

  it('refuses a ball after the game is over', () => {
    const { game } = play(solo(), ...Array<number>(20).fill(0))
    expect(() => bowl(game, [])).toThrow()
  })
})

describe('turns', () => {
  it('lets each bowler bowl a whole frame in turn', () => {
    let { game } = play(duo(), 7)
    expect(game.current).toBe(0)
    expect(game.ball).toBe(1)
    game = play(game, 0).game
    expect(game.current).toBe(1)
    expect(game.frame).toBe(0)
    expect(game.ball).toBe(0)
    game = play(game, 3, 4).game
    expect(game.current).toBe(0)
    expect(game.frame).toBe(1)
  })

  it('ends the frame at once on a strike', () => {
    const { game, last } = play(duo(), 10)
    expect(last.strike).toBe(true)
    expect(last.frameDone).toBe(true)
    expect(game.current).toBe(1)
    expect(game.ball).toBe(0)
  })

  it('clears knocked-down pins before the next ball', () => {
    const first = bowl(solo(), [7, 10])
    expect(first.game.standing).toEqual([7, 10])
  })

  it('ends when the last bowler finishes their tenth', () => {
    const frame = [3, 4]
    let { game } = play(
      duo(),
      ...Array.from({ length: 9 }, () => [...frame, ...frame]).flat(),
    )
    game = play(game, 3, 4).game
    expect(game.over).toBe(false)
    game = play(game, 3, 4).game
    expect(game.over).toBe(true)
  })
})

describe('the result', () => {
  function twoGames(second: number[]) {
    const seq: number[] = []
    for (let f = 0; f < 9; f++) seq.push(3, 4, ...second)
    return play(duo(), ...seq, 3, 4, 7, 0).game
  }

  it('gives the win to the highest total', () => {
    const game = twoGames([4, 4])
    expect(game.over).toBe(true)
    expect(outcome(game)).toEqual({ kind: 'won', winner: 1, total: 79 })
    expect(totalOf(game.bowlers[0])).toBe(70)
  })

  it('shares a tie between everyone on the highest total', () => {
    expect(outcome(twoGames([3, 4]))).toEqual({
      kind: 'tie',
      winners: [0, 1],
      total: 70,
    })
  })

  it('has no winner in a solo game, just a score', () => {
    const { game } = play(solo(), ...OPEN_9, 7, 0)
    expect(outcome(game)).toEqual({ kind: 'solo', total: 70 })
  })
})

describe('splits in the tenth frame', () => {
  it('rings a split left at the fresh rack after a tenth-frame strike', () => {
    let { game } = play(solo(), ...Array.from({ length: 18 }, () => 0))
    game = bowl(game, []).game
    const second = bowl(game, [7, 10])
    expect(second.delivery.split).toBe(true)
    expect(second.game.over).toBe(false)
    const third = bowl(second.game, [])
    expect(third.game.over).toBe(true)
    expect(sheet(third.game)[9]).toEqual({
      marks: [
        { text: 'X', split: false },
        { text: '8', split: true },
        { text: '/', split: false },
      ],
      total: 20,
    })
  })

  it('rings a split on the fresh rack of the bonus ball after a tenth spare', () => {
    let { game } = play(solo(), ...Array.from({ length: 18 }, () => 0))
    game = bowl(game, [7, 10]).game
    const spare = bowl(game, [])
    expect(spare.delivery.spare).toBe(true)
    const bonus = bowl(spare.game, [4, 6])
    expect(bonus.delivery.split).toBe(true)
    expect(bonus.game.over).toBe(true)
    expect(sheet(bonus.game)[9].total).toBe(18)
  })
})
