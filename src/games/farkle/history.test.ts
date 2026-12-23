import { describe, expect, it } from 'vitest'
import { bank, choose, newGame, roll, toggle, type Game } from './game'
import { changesBetween } from './history'

const NAMES = ['Player 1', 'Player 2'] as const
const between = (a: Game, b: Game) => changesBetween(a, b, NAMES)

/** An rng that makes the next dice land on these faces. */
const dice =
  (...faces: number[]) =>
  () =>
    (faces.shift()! - 0.5) / 6

const OPENING = roll(newGame(), dice(1, 5, 2, 3, 4, 6))
const STRAIGHTLESS = roll(newGame(), dice(1, 5, 2, 3, 4, 4))

describe('Farkle history', () => {
  it('logs a roll, then what was kept from it', () => {
    expect(between(newGame(), STRAIGHTLESS)).toEqual([
      { seat: 0, kind: 'move', text: 'Rolled 1 5 2 3 4 4' },
    ])
    const kept = choose(STRAIGHTLESS, [0, 1])
    const next = roll(kept, dice(1, 2, 3, 4))
    expect(between(kept, next)[0].text).toBe('Kept 1 5 for 150, rolled 1 2 3 4')
  })

  it('says nothing about choosing dice', () => {
    expect(between(STRAIGHTLESS, toggle(STRAIGHTLESS, 0))).toEqual([])
  })

  it('logs hot dice, a farkle and a bank', () => {
    const all = choose(OPENING, [0, 1, 2, 3, 4, 5])
    expect(between(all, roll(all, dice(1, 2, 3, 4, 4, 6)))[0].text).toBe(
      'Kept 1 5 2 3 4 6 for 1,500, hot dice, rolled 1 2 3 4 4 6',
    )
    const kept = choose(STRAIGHTLESS, [0, 1])
    expect(between(kept, roll(kept, dice(2, 3, 4, 6)))).toEqual([
      {
        seat: 0,
        kind: 'move',
        text: 'Kept 1 5 for 150, rolled 2 3 4 6. Farkle, lost 150',
      },
    ])
    expect(between(kept, bank(kept))[0].text).toBe(
      'Kept 1 5 for 150, banked 150',
    )
  })

  it('ends with the result, after the last bank or farkle', () => {
    const last: Game = { ...newGame(), turn: 1, leader: 0, scores: [10_000, 0] }
    const farkled = roll(last, dice(2, 2, 3, 3, 4, 6))
    expect(between(last, farkled)).toEqual([
      { seat: 1, kind: 'move', text: 'Rolled 2 2 3 3 4 6. Farkle' },
      { seat: null, kind: 'result', text: 'Player 1 wins, 10,000 to 0' },
    ])
    const level: Game = { ...last, scores: [10_000, 9_850] }
    const kept = choose(roll(level, dice(1, 5, 2, 3, 4, 4)), [0, 1])
    expect(between(kept, bank(kept)).at(-1)).toEqual({
      seat: null,
      kind: 'result',
      text: 'Draw at 10,000 each',
    })
  })
})
