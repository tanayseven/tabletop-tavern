import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import {
  bidProblem,
  callLiar,
  canCallLiar,
  canRaise,
  countIn,
  isLegalBid,
  minRaise,
  newGame,
  nextRound,
  nextSeat,
  openingRoll,
  placeBid,
  placing,
  rollDie,
  seatsIn,
  smallestRaises,
  tally,
  totalDice,
  withHands,
  type Bid,
  type Face,
  type Game,
} from './game'

/** Always rolls `face`: `rollDie` maps rng values into sixths. */
function always(face: Face): Rng {
  return () => (face - 1) / 6 + 0.01
}

/** Rolls through `faces` in order, then repeats them. */
function sequence(...faces: Face[]): Rng {
  let i = 0
  return () => (faces[i++ % faces.length] - 1) / 6 + 0.01
}

function bid(quantity: number, face: Face): Bid {
  return { quantity, face }
}

/** Places every bid in turn; fails the test if any is refused. */
function bids(game: Game, ...list: [number, Face][]): Game {
  let g = game
  for (const [quantity, face] of list) {
    const next = placeBid(g, bid(quantity, face))
    expect(next, `bid ${quantity} ${face}s refused`).not.toBe(g)
    g = next
  }
  return g
}

const FIVE_EACH = [
  [1, 2, 3, 4, 5],
  [2, 2, 3, 6, 6],
  [1, 4, 4, 5, 6],
  [3, 3, 5, 5, 6],
]

describe('rolling', () => {
  it('maps the rng onto the six faces', () => {
    expect(rollDie(() => 0)).toBe(1)
    expect(rollDie(() => 0.5)).toBe(4)
    expect(rollDie(() => 0.9999)).toBe(6)
  })

  it('deals five dice to every player and none to empty seats', () => {
    const g = newGame(3, 0, always(4))
    expect(g.counts).toEqual([5, 5, 5, 0])
    expect(g.dice[0]).toEqual([4, 4, 4, 4, 4])
    expect(g.dice[3]).toEqual([])
    expect(totalDice(g)).toBe(15)
  })

  it('shows every hand in ascending order', () => {
    const g = newGame(2, 0, sequence(6, 2, 5, 1, 3))
    expect(g.dice[0]).toEqual([1, 2, 3, 5, 6])
  })
})

describe('bidding rules', () => {
  it("doesn't let the round's first bidder call Liar: there is no bid yet", () => {
    const g = withHands(2, 0, FIVE_EACH)
    expect(canCallLiar(g)).toBe(false)
    expect(callLiar(g)).toBe(g)
  })

  it('refuses an opening bid on ones', () => {
    expect(bidProblem(null, bid(2, 1), 10)).toMatch(/opening bid/)
    expect(isLegalBid(null, bid(1, 2), 10)).toBe(true)
    expect(isLegalBid(null, bid(4, 6), 10)).toBe(true)
  })

  it('takes a higher quantity, or the same quantity of a higher face', () => {
    const after = bid(3, 4)
    for (const ok of [bid(3, 5), bid(3, 6), bid(4, 2), bid(6, 3)]) {
      expect(isLegalBid(after, ok, 10)).toBe(true)
    }
    expect(isLegalBid(after, bid(3, 3), 10)).toBe(false)
    expect(isLegalBid(after, bid(3, 4), 10)).toBe(false)
  })

  it('refuses a lower quantity, even of a higher face', () => {
    expect(isLegalBid(bid(3, 4), bid(2, 6), 10)).toBe(false)
  })

  it('switches to ones at half the quantity, rounded up', () => {
    expect(minRaise(bid(5, 4), 1, 20)).toBe(3)
    expect(minRaise(bid(4, 4), 1, 20)).toBe(2)
    expect(isLegalBid(bid(5, 4), bid(3, 1), 20)).toBe(true)
    expect(bidProblem(bid(5, 4), bid(2, 1), 20)).toMatch(/at least 3/)
  })

  it('switches away from ones at double the quantity plus one', () => {
    expect(minRaise(bid(2, 1), 2, 20)).toBe(5)
    expect(isLegalBid(bid(2, 1), bid(5, 2), 20)).toBe(true)
    expect(bidProblem(bid(2, 1), bid(4, 6), 20)).toMatch(/at least 5/)
  })

  it('needs a higher quantity for ones over ones', () => {
    expect(isLegalBid(bid(2, 1), bid(2, 1), 20)).toBe(false)
    expect(isLegalBid(bid(2, 1), bid(3, 1), 20)).toBe(true)
  })

  it('never lets a bid exceed the dice in play', () => {
    expect(bidProblem(null, bid(11, 6), 10)).toMatch(/only 10 dice/)
    expect(isLegalBid(null, bid(10, 6), 10)).toBe(true)
    expect(isLegalBid(null, bid(0, 6), 10)).toBe(false)
    expect(minRaise(bid(10, 6), 2, 10)).toBeNull()
  })

  it('leaves Liar as the only choice when no higher bid exists', () => {
    // Two dice in play: after "2 sixes" nothing on twos to sixes fits, and a
    // switch to ones needs only 1 -- so go one step further, to "2 ones".
    let g = withHands(2, 0, [[6], [1]], null)
    g = bids(g, [2, 6], [2, 1])
    expect(smallestRaises(g)).toEqual([])
    expect(canRaise(g)).toBe(false)
    expect(canCallLiar(g)).toBe(true)
  })

  it('refuses an illegal bid by returning the same game', () => {
    const g = bids(withHands(2, 0, FIVE_EACH), [3, 4])
    expect(placeBid(g, bid(2, 5))).toBe(g)
  })

  it('records the bid, its bidder, and passes the turn on', () => {
    const g = bids(withHands(3, 1, FIVE_EACH), [2, 3])
    expect(g.bid).toEqual({ quantity: 2, face: 3, by: 1 })
    expect(g.latest[1]).toEqual({ quantity: 2, face: 3 })
    expect(g.turn).toBe(2)
  })
})

describe('ones are wild', () => {
  it('counts ones toward a bid on any other face', () => {
    const dice: Face[][] = [
      [1, 4, 4],
      [1, 2, 6],
    ]
    expect(tally(dice, 4)).toEqual({ face: 2, ones: 2, total: 4 })
    expect(countIn([1, 4, 4], 4)).toBe(3)
  })

  it('counts only ones toward a bid on ones', () => {
    const dice: Face[][] = [
      [1, 4, 4],
      [1, 2, 6],
    ]
    expect(tally(dice, 1)).toEqual({ face: 2, ones: 0, total: 2 })
    expect(countIn([1, 4, 4], 1)).toBe(1)
  })
})

describe('challenges', () => {
  // Fours and ones across the table: 1+1 (seat 0: a one and a four) +
  // 0 (seat 1) + 3 (seat 2: a one and two fours) + 0 (seat 3) = 5.
  const table = () => withHands(4, 0, FIVE_EACH)

  it('lets an exactly met bid stand, and the challenger loses a die', () => {
    const g = callLiar(bids(table(), [5, 4]))
    expect(g.phase).toBe('reveal')
    expect(g.reveal).toMatchObject({
      stands: true,
      challenger: 1,
      loser: 1,
      tally: { face: 3, ones: 2, total: 5 },
    })
    expect(g.counts).toEqual([5, 4, 5, 5])
  })

  it('fails a bid short by one, and the bidder loses a die', () => {
    const g = callLiar(bids(table(), [6, 4]))
    expect(g.reveal).toMatchObject({ stands: false, loser: 0 })
    expect(g.counts).toEqual([4, 5, 5, 5])
  })

  it('keeps the rolled dice through the reveal so the count can be read', () => {
    const g = callLiar(bids(table(), [6, 4]))
    expect(g.dice[0]).toHaveLength(5)
  })

  it('re-rolls everyone, and the loser bids first with one die fewer', () => {
    const revealed = callLiar(bids(table(), [6, 4]))
    const g = nextRound(revealed, always(3))
    expect(g.phase).toBe('bidding')
    expect(g.turn).toBe(0)
    expect(g.dice[0]).toEqual([3, 3, 3, 3])
    expect(g.dice[1]).toEqual([3, 3, 3, 3, 3])
    expect(g.bid).toBeNull()
    expect(g.latest).toEqual([null, null, null, null])
  })

  it("ignores Next round when there's nothing to finish", () => {
    const g = table()
    expect(nextRound(g)).toBe(g)
  })
})

describe('turn order and dropping out', () => {
  it('goes round in seat order', () => {
    let g = withHands(4, 2, FIVE_EACH)
    const order = [g.turn]
    for (let q = 1; q <= 4; q++) {
      g = bids(g, [q, 2])
      order.push(g.turn)
    }
    expect(order).toEqual([2, 3, 0, 1, 2])
  })

  it('skips players who are out', () => {
    const g = withHands(4, 0, [[2, 3], [], [4], [5]])
    expect(seatsIn(g)).toEqual([0, 2, 3])
    expect(nextSeat(g, 0)).toBe(2)
    expect(bids(g, [1, 2]).turn).toBe(2)
    expect(nextSeat(g, 3)).toBe(0)
  })

  it('puts out a player who loses their last die; the next one in starts', () => {
    // Computer A, down to one die, bids a single six that isn't there.
    let g = withHands(4, 1, [[2, 3], [5], [4], [3]])
    g = callLiar(bids(g, [1, 6]))
    expect(g.reveal).toMatchObject({ loser: 1, out: true })
    expect(g.counts[1]).toBe(0)
    expect(g.phase).toBe('reveal')

    g = nextRound(g, always(2))
    expect(g.turn).toBe(2)
    expect(g.dice[1]).toEqual([])
  })

  it('ends the game at once when you lose your last die, with your placing', () => {
    // You hold one die and wrongly challenge a true bid, with three still in.
    let g = withHands(4, 3, [[6], [2, 2], [3, 3], [2]])
    g = callLiar(bids(g, [3, 2]))
    expect(g.phase).toBe('over')
    expect(g.winner).toBeNull()
    expect(placing(g)).toBe(4)
  })

  it('places you 2nd in a two-player game', () => {
    let g = withHands(2, 1, [[6], [2, 2]])
    g = callLiar(bids(g, [2, 2]))
    expect(g.phase).toBe('over')
    expect(g.winner).toBe(1)
    expect(placing(g)).toBe(2)
  })

  it('plays on when no seat is the person', () => {
    let g = withHands(3, 2, [[6], [2, 2], [2]], null)
    g = callLiar(bids(g, [3, 2]))
    expect(g.phase).toBe('reveal')
    expect(g.counts[0]).toBe(0)
  })
})

describe('winning', () => {
  it('makes the last player with dice the winner', () => {
    let g = withHands(3, 0, [[2, 3], [], [6]])
    g = callLiar(bids(g, [2, 6])) // only one six: you bid it, and lose a die
    expect(g.phase).toBe('reveal')
    g = nextRound(g, always(3)) // one die each, both showing 3
    g = callLiar(bids(g, [2, 5])) // no fives at all: your last die goes
    expect(g.phase).toBe('over')
    expect(g.winner).toBe(2)

    let w = withHands(2, 0, [[4, 4], [6]])
    w = callLiar(bids(w, [2, 4])) // Computer A calls a true bid, and is out
    expect(w.winner).toBe(0)
    expect(placing(w)).toBe(1)
  })

  it('ignores bids and calls once the game is over', () => {
    let g = withHands(2, 0, [[4, 4], [6]])
    g = callLiar(bids(g, [2, 4]))
    expect(placeBid(g, bid(3, 4))).toBe(g)
    expect(callLiar(g)).toBe(g)
    expect(nextRound(g)).toBe(g)
  })
})

describe('the opening roll', () => {
  it('lets the highest roll bid first', () => {
    const opening = openingRoll(3, sequence(2, 6, 4))
    expect(opening.first).toBe(1)
    expect(opening.rounds).toHaveLength(1)
  })

  it('has only the tied players roll again', () => {
    // You and Computer B tie on 5; the re-roll is between those two only.
    const opening = openingRoll(3, sequence(5, 3, 5, 2, 4))
    expect(opening.rounds).toHaveLength(2)
    expect(opening.rounds[1].map((r) => r.seat)).toEqual([0, 2])
    expect(opening.first).toBe(2)
  })

  it('cannot hang on a die that always ties', () => {
    const opening = openingRoll(4, always(6))
    expect(opening.rounds.length).toBeLessThanOrEqual(10)
    expect(opening.first).toBe(0)
  })
})
