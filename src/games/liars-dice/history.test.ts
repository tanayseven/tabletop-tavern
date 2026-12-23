import { describe, expect, it } from 'vitest'
import { callLiar, nextRound, placeBid, withHands, type Game } from './game'
import { changesBetween } from './history'

const HANDS = [
  [2, 2, 5],
  [1, 4, 6],
  [3, 3],
]
const deal = (hands = HANDS) => withHands(3, 0, hands)
const bid = (game: Game, quantity: number, face: 2 | 4) =>
  placeBid(game, { quantity, face })

describe("Liar's Dice history", () => {
  it('logs a bid for whoever made it', () => {
    const start = deal()
    expect(changesBetween(start, bid(start, 2, 2))).toEqual([
      { seat: 0, kind: 'move', text: 'Bid 2 twos' },
    ])
  })

  it('logs a call, the count it showed and the die it cost', () => {
    const before = bid(deal(), 4, 2)
    expect(changesBetween(before, callLiar(before))).toEqual([
      { seat: 1, kind: 'move', text: 'Called Liar on 4 twos' },
      { seat: null, kind: 'note', text: 'The count is 3: the bid fails' },
      { seat: 0, kind: 'move', text: 'Lost a die, 2 left' },
    ])
  })

  it('marks a new round, and gives no hand away', () => {
    const called = callLiar(bid(deal(), 4, 2))
    const next = nextRound(called, () => 0.99)
    expect(changesBetween(called, next)).toEqual([
      { seat: null, kind: 'note', text: 'New round, 7 dice in play' },
    ])
  })

  it('ends with where you finished', () => {
    const lost = bid(deal([[2], [4, 6], [3, 3]]), 4, 2)
    expect(changesBetween(lost, callLiar(lost)).slice(2)).toEqual([
      { seat: 0, kind: 'move', text: 'Lost the last die and went out' },
      { seat: null, kind: 'result', text: 'You finish 3rd' },
    ])
    const start = withHands(2, 0, [[2], [2]])
    const won = bid(start, 2, 2)
    expect(changesBetween(won, callLiar(won)).at(-1)?.text).toBe('You win')
    const beaten = bid(withHands(2, 0, [[2], [4]]), 2, 2)
    expect(changesBetween(beaten, callLiar(beaten)).at(-1)?.text).toBe(
      'Computer A wins. You finish 2nd',
    )
  })

  it('logs nothing when a new game replaces a finished one', () => {
    const won = bid(withHands(2, 0, [[2], [2]]), 2, 2)
    expect(changesBetween(callLiar(won), deal())).toEqual([])
  })
})
