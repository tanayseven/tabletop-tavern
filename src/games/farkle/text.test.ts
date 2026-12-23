import { describe, expect, it } from 'vitest'
import { bank, gameOf, newGame, rollFaces, toggle, type Game } from './game'
import {
  choiceLine,
  points,
  statusLine,
  turnLine,
  turnPoints,
  type Names,
} from './text'

const NAMES: Names = ['Player 1', 'Player 2']

function tap(game: Game, ...indices: number[]): Game {
  return indices.reduce(toggle, game)
}

describe('statusLine', () => {
  it('names who rolls first before anything has happened', () => {
    expect(statusLine(newGame(), NAMES)).toBe('Player 1 to roll.')
  })

  it('reports the roll and whose choice it is', () => {
    const game = rollFaces(newGame(), [1, 5, 2, 3, 6, 6])
    expect(statusLine(game, NAMES)).toBe(
      'Player 1 rolled 1, 5, 2, 3, 6, 6. Player 1 to choose dice.',
    )
  })

  it('reports a farkle and how much it lost', () => {
    const game = tap(gameOf({ faces: [1, 2, 3, 4, 6, 6], turnTotal: 350 }), 0)
    const next = rollFaces(game, [2, 3, 4, 6, 6])
    expect(statusLine(next, NAMES)).toBe(
      'Player 1 rolled 2, 3, 4, 6, 6 — Farkle! Lost 450. Player 2 to roll.',
    )
  })

  it('reports hot dice', () => {
    const game = tap(gameOf({ faces: [1, 1, 1, 5, 5, 5] }), 0, 1, 2, 3, 4, 5)
    const next = rollFaces(game, [1, 2, 3, 4, 6, 6])
    expect(statusLine(next, NAMES)).toMatch(/^Hot dice!/)
  })

  it('reports a bank', () => {
    const game = tap(gameOf({ faces: [5, 2, 3, 4, 6, 6], turnTotal: 1_200 }), 0)
    expect(statusLine(bank(game), NAMES)).toBe(
      'Player 1 banked 1,250. Player 2 to roll.',
    )
  })

  it('says it is the final turn and what is needed to pass the leader', () => {
    const game = tap(
      gameOf({
        faces: [1, 2, 3, 4, 6, 6],
        turnTotal: 400,
        scores: [9_600, 7_000],
      }),
      0,
    )
    expect(statusLine(bank(game), NAMES)).toBe(
      'Player 1 banked 500. Final turn: Player 2 to roll, needing 3,150 to pass Player 1.',
    )
  })

  it('names the winner, or the draw, at the end', () => {
    const final = (turnTotal: number) =>
      bank(
        tap(
          gameOf({
            faces: [1, 2, 3, 4, 6, 6],
            turnTotal,
            scores: [10_000, 9_000],
            turn: 1,
            leader: 0,
          }),
          0,
        ),
      )
    expect(statusLine(final(1_000), NAMES)).toMatch(
      /Player 2 wins, 10,100 to 10,000!$/,
    )
    expect(statusLine(final(900), NAMES)).toMatch(
      /It's a draw at 10,000 each!$/,
    )
  })
})

describe('turnLine', () => {
  const rolled = rollFaces(newGame(), [1, 5, 2, 3, 6, 6])

  it('asks for scoring dice after a roll', () => {
    expect(turnLine(rolled)).toBe('Turn total: 0 · Choose scoring dice')
  })

  it('shows the choice and the next roll', () => {
    expect(turnLine(tap(rolled, 0, 1))).toBe(
      'Turn total: 0 · Chosen: 150 · Next roll: 4 dice',
    )
  })

  it('says when the choice is not a scoring set', () => {
    expect(turnLine(tap(rolled, 0, 2))).toBe(
      'Turn total: 0 · Chosen: not a scoring set',
    )
  })

  it('flags hot dice', () => {
    const game = tap(gameOf({ aside: [1, 5, 5], faces: [3, 3, 3] }), 3, 4, 5)
    expect(turnLine(game)).toMatch(/Hot dice, next roll: 6 dice$/)
  })
})

describe('the turn total and the choice apart', () => {
  it('says the same as the one line', () => {
    const start = newGame()
    expect(turnPoints(start)).toBe(0)
    expect(turnLine(start)).toBe('Turn total: 0 · Next roll: 6 dice')
    const game = tap(gameOf({ aside: [1, 5, 5], faces: [3, 3, 3] }), 3)
    expect(turnLine(game)).toBe(
      `Turn total: ${points(turnPoints(game))} · ${choiceLine(game)}`,
    )
  })
})

describe('points', () => {
  it('groups thousands', () => {
    expect(points(10_000)).toBe('10,000')
    expect(points(50)).toBe('50')
  })
})
