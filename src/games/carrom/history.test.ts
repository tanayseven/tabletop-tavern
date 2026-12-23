import { describe, expect, it } from 'vitest'
import {
  gameOf,
  newMatch,
  runToRest,
  strike,
  type Report,
  type Seat,
} from './game'
import { boardText, strokeChanges } from './history'

const nameOf = (seat: Seat) => `Player ${seat + 1}`
const NOTHING: Report = {
  seat: 0,
  own: 0,
  opponent: 0,
  queen: false,
  striker: false,
  events: [],
}
const after = (last: Partial<Report>, rest = {}) =>
  strokeChanges(
    { ...newMatch(), ...rest, last: { ...NOTHING, ...last } },
    nameOf,
  )

describe('Carrom history', () => {
  it('has nothing to say before the first stroke', () => {
    expect(strokeChanges(newMatch(), nameOf)).toEqual([])
  })

  it('logs a real stroke once it has come to rest', () => {
    const game = runToRest(strike(newMatch(), { x: 370, angle: 80, power: 5 }))
    expect(strokeChanges(game, nameOf)).toEqual([
      { seat: 0, kind: 'move', text: 'Pocketed nothing: missed the pack' },
    ])
  })

  it('lists what was pocketed and what the rules did about it', () => {
    expect(after({ own: 2, queen: true })[0].text).toBe(
      'Pocketed 2 white, the queen',
    )
    expect(
      after({
        seat: 1,
        own: 1,
        striker: true,
        events: [
          { kind: 'striker-foul' },
          { kind: 'own-returned', count: 1 },
          { kind: 'penalty-paid' },
        ],
      }),
    ).toEqual([
      {
        seat: 1,
        kind: 'move',
        text: 'Pocketed 1 black, the striker: foul, 1 coin returned, penalty coin paid',
      },
    ])
  })

  it('adds the board and the match as results', () => {
    const lines = after(
      { own: 1, events: [{ kind: 'board-won', winner: 0, points: 7 }] },
      {
        boardNo: 4,
        scores: [26, 10],
        boardOver: { winner: 0, points: 7 },
        matchOver: { winner: 0, afterEight: false },
      },
    )
    expect(lines.map((l) => l.text)).toEqual([
      'Pocketed 1 white',
      'Player 1 wins board 4, 7 points',
      'Player 1 wins the match 26 to 10',
    ])
  })

  it('names each new board, and the decider', () => {
    expect(boardText(gameOf({ boardNo: 2 }))).toBe('Board 2')
    expect(boardText(gameOf({ boardNo: 9 }))).toBe('Board 9, the decider')
  })
})
