import { describe, expect, it } from 'vitest'
import {
  BOX_IDS,
  choose,
  newGame,
  roll,
  setHolds,
  toggleHold,
  type Game,
  type Sheet,
} from './game'
import { changesBetween } from './history'

const nameOf = (seat: number) => `Player ${seat + 1}`
const between = (a: Game, b: Game) => changesBetween(a, b, nameOf)

describe('Yacht history', () => {
  it('logs each roll, saying which dice were kept', () => {
    const start = newGame(2)
    const first = roll(start, [3, 3, 1, 5, 6])
    expect(between(start, first)).toEqual([
      { seat: 0, kind: 'move', text: 'Rolled 3 3 1 5 6' },
    ])
    const held = setHolds(first, [true, true, false, false, false])
    expect(between(held, roll(held, [1, 1, 3, 2, 4]))[0].text).toBe(
      'Kept 3 3, rolled 3 2 4',
    )
  })

  it('says nothing about holding dice', () => {
    const rolled = roll(newGame(1), [3, 3, 1, 5, 6])
    expect(between(rolled, toggleHold(rolled, 0))).toEqual([])
  })

  it('logs a score for the player who made it, not the next one', () => {
    const rolled = roll(newGame(2), [3, 3, 1, 5, 6])
    expect(between(rolled, choose(rolled, 'threes'))).toEqual([
      { seat: 0, kind: 'move', text: '6 in Threes' },
    ])
  })

  /** Every box holds 0 but Choice, which only the last seat has yet to fill. */
  function lastTurn(others: readonly number[]): Game {
    const sheet = (choice: number | null) =>
      Object.fromEntries(
        BOX_IDS.map((box) => [box, box === 'choice' ? choice : 0]),
      ) as Sheet
    return {
      ...newGame((others.length + 1) as 1 | 2, others.length),
      sheets: [...others.map(sheet), sheet(null)],
    }
  }

  it.each([
    [[], 'Final score 18'],
    [[10], 'Player 2 wins with 18'],
    [[18], 'Shared win: Player 1 and Player 2 with 18 each'],
  ])('ends with the result against %j', (others, text) => {
    const rolled = roll(lastTurn(others), [3, 3, 1, 5, 6])
    const lines = between(rolled, choose(rolled, 'choice'))
    expect(lines).toEqual([
      { seat: others.length, kind: 'move', text: '18 in Choice' },
      { seat: null, kind: 'result', text },
    ])
  })
})
