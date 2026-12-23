import { describe, expect, it } from 'vitest'
import { newGame, type Outcome, type Report } from './game'
import { describeResult, describeRoll } from './history'

const outcome: Outcome = {
  path: [2, 3, 4],
  landed: 4,
  final: 4,
  bounced: false,
  stayed: false,
  jump: null,
}
const report = (change: Partial<Report> = {}): Report => ({
  seat: 1,
  dice: [3],
  moved: 3,
  from: 1,
  outcome,
  forfeitedTo: null,
  sentBack: [],
  rollAgain: false,
  place: null,
  lastSeat: null,
  ...change,
})

describe('Snakes and Ladders history', () => {
  it('says the roll and where it led, without the name', () => {
    expect(describeRoll(report())).toBe('Rolled 3: square 1 to 4')
    expect(
      describeRoll(
        report({ outcome: { ...outcome, jump: 'ladder', final: 14 } }),
      ),
    ).toBe('Rolled 3: square 1 to 4, then climbed a ladder to 14')
    expect(describeRoll(report({ dice: [3, 5] }))).toMatch(
      /^Rolled 3 and 5, moved 3: /,
    )
  })

  it('names a place taken, a forfeit and the result', () => {
    const end = { ...outcome, landed: 100, final: 100 }
    expect(describeRoll(report({ from: 97, outcome: end, place: 1 }))).toBe(
      'Rolled 3: square 97 to 100, finishing 1st',
    )
    expect(
      describeRoll(report({ moved: 6, outcome: null, forfeitedTo: 8 })),
    ).toMatch(/^Rolled 6 — a third six in a row.*square 8$/)

    const name = (seat: number) => `Computer ${seat + 1}`
    const over = { ...newGame(3), over: true }
    expect(describeResult({ ...over, places: [1] }, name)).toBe(
      'Computer 2 wins',
    )
    expect(describeResult({ ...over, places: [1, 0, 2] }, name)).toBe(
      'Final places: 1st Player 2, 2nd Player 1, 3rd Player 3',
    )
  })
})
