import { describe, expect, it } from 'vitest'
import { callLiar, placeBid, withHands, type Game } from './game'
import {
  bidText,
  dieLabel,
  openingLead,
  openingText,
  seatLabel,
  seatNote,
  statusText,
} from './text'

function after(game: Game, quantity: number, face: 1 | 2 | 3 | 4 | 5 | 6) {
  return placeBid(game, { quantity, face })
}

describe('the wording', () => {
  it('names bids in the singular and the plural', () => {
    expect(bidText({ quantity: 3, face: 4 })).toBe('3 fours')
    expect(bidText({ quantity: 1, face: 6 })).toBe('1 six')
    expect(bidText({ quantity: 2, face: 1 })).toBe('2 ones')
  })

  it('names whose turn it is and the bid to beat', () => {
    const g = withHands(3, 0, [[2, 3], [4], [5]])
    expect(statusText(g)).toMatch(/Your turn — open the bidding/)
    const next = after(g, 2, 3)
    expect(statusText(next)).toBe('You bid 2 threes. Computer A is thinking…')
    expect(statusText(after(next, 3, 3))).toMatch(
      /^Computer A bid 3 threes\. Computer B is thinking/,
    )
  })

  it('says when calling is the only choice left', () => {
    let g = withHands(2, 0, [[6], [1]])
    g = after(after(g, 2, 6), 2, 1)
    expect(statusText(g)).toMatch(/no higher bid is possible, so call Liar/)
  })

  it('gives the count and who lost a die after a challenge', () => {
    const g = callLiar(
      after(
        withHands(2, 1, [
          [1, 4],
          [4, 6],
        ]),
        4,
        4,
      ),
    )
    expect(statusText(g)).toBe(
      "You called Liar on Computer A's 4 fours. The count is 3 " +
        '(2 fours + 1 one): the bid fails. Computer A loses a die.',
    )
  })

  it('counts only ones on a bid on ones', () => {
    let g = withHands(2, 0, [
      [1, 4],
      [1, 6],
    ])
    g = callLiar(after(after(g, 2, 4), 1, 1))
    expect(statusText(g)).toMatch(
      /The count is 2 \(ones only\): the bid stands\. You lose a die\./,
    )
  })

  it('tells you your placing when you are out', () => {
    let g = withHands(3, 2, [[6], [2, 2], [2]])
    g = callLiar(after(g, 3, 2))
    expect(statusText(g)).toMatch(/You lose your last die and finish 3rd\.$/)
  })

  it('announces a win', () => {
    let g = withHands(2, 0, [[4, 4], [6]])
    g = callLiar(after(g, 2, 4))
    expect(statusText(g)).toMatch(
      /Computer A loses its last die and is out\. You win!$/,
    )
  })

  it('reads the opening roll, with any re-rolls', () => {
    expect(
      openingText({
        first: 1,
        rounds: [
          [
            { seat: 0, roll: 5 },
            { seat: 1, roll: 5 },
          ],
          [
            { seat: 0, roll: 2 },
            { seat: 1, roll: 4 },
          ],
        ],
      }),
    ).toBe(
      'You 5, Computer A 5. Tie, rolled again: You 2, Computer A 4. ' +
        'Computer A bids first.',
    )
  })

  it('sums up the opening roll for the status line', () => {
    const tied = {
      first: 1 as const,
      rounds: [
        [
          { seat: 0 as const, roll: 5 as const },
          { seat: 1 as const, roll: 5 as const },
        ],
        [
          { seat: 0 as const, roll: 2 as const },
          { seat: 1 as const, roll: 4 as const },
        ],
      ],
    }
    expect(openingLead(tied)).toBe(
      'Computer A won the opening roll with a 4 after a tie.',
    )
    expect(
      openingLead({
        first: 0,
        rounds: [
          [
            { seat: 0, roll: 6 },
            { seat: 1, roll: 3 },
          ],
        ],
      }),
    ).toBe('You won the opening roll with a 6.')
  })

  it('labels seats and dice without relying on colour', () => {
    const g = after(withHands(2, 0, [[2, 3], [4]]), 1, 3)
    expect(seatLabel(g, 0)).toBe('You, 2 dice, latest bid 1 three')
    expect(seatLabel(g, 1)).toBe('Computer A, 1 die, to bid')
    expect(seatNote(g, 1)).toBe('to bid')
    expect(seatNote(g, 0)).toBe('bid 1 three')
    expect(dieLabel(4, true, false)).toBe('4')
    expect(dieLabel(4, true, true)).toBe('4, counts')
    expect(dieLabel(4, false, false)).toBe('hidden die')
    expect(dieLabel(null, false, false)).toBe('lost die')
  })
})
