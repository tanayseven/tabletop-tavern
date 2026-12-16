import { describe, expect, it } from 'vitest'
import { LINED_UP, parked, QUEEN_ON_SPOT } from './fixtures'
import { angleTo, gameOf, newMatch, runToRest, strike, type Seat } from './game'
import { aimWords, matchText, piecesText, statusText } from './text'

const names = (seat: Seat) => `Player ${seat + 1}`

const STRAIGHT = {
  x: 200,
  angle: Math.round(angleTo(0, 200, LINED_UP[0], LINED_UP[1]) * 10) / 10,
  power: 30,
}

describe('carrom wording', () => {
  it('names the breaker and the attempt', () => {
    expect(statusText(newMatch(), names)).toBe(
      'Player 1 (White) to break. Break attempt 1 of 3.',
    )
    expect(statusText(newMatch(1), names)).toBe(
      'Player 2 (White) to break. Break attempt 1 of 3.',
    )
  })

  it('announces what a stroke pocketed, then whose turn it is', () => {
    const game = runToRest(
      strike(
        gameOf({
          pieces: [['B', ...LINED_UP], ...parked(8, 8), QUEEN_ON_SPOT],
        }),
        STRAIGHT,
      ),
    )
    expect(statusText(game, names)).toBe(
      'Player 1 pocketed 1 black. Player 2 (Black) to strike.',
    )
  })

  it('says only that pieces are moving while they are', () => {
    const moving = strike(newMatch(), { x: 370, angle: 0, power: 100 })
    expect(statusText(moving, names)).toBe('Pieces moving…')
  })

  it('asks for the striker to be moved off a coin', () => {
    expect(
      statusText(newMatch(), names, { thinking: false, blocked: true }),
    ).toContain('would sit on a coin')
  })

  it('reminds whoever must cover the queen', () => {
    const game = gameOf({
      pieces: parked(6, 9),
      queen: { state: 'pending', by: 0 },
    })
    expect(statusText(game, names)).toContain('Cover the queen')
    expect(piecesText(game, names)).toContain(
      'queen pocketed by Player 1, not yet covered',
    )
  })

  it('counts every set in words, and any penalty owed', () => {
    const game = gameOf({
      pieces: [...parked(7, 9), QUEEN_ON_SPOT],
      due: [0, 2],
    })
    expect(piecesText(game, names)).toBe(
      'On the board: White 7 (Player 1), Black 9 (Player 2), queen on the board · Player 2 owes 2 penalty coins',
    )
  })

  it('reports the board and the match score', () => {
    expect(matchText(newMatch(), names)).toBe(
      'Board 1 of 8 · Player 1 0, Player 2 0',
    )
    expect(matchText(gameOf({ boardNo: 9 }), names)).toContain(
      'Board 9 (deciding)',
    )
  })

  it('announces the match result', () => {
    const game = runToRest(
      strike(
        gameOf({
          boardNo: 5,
          scores: [20, 12],
          pieces: [['W', ...LINED_UP], ...parked(0, 5)],
          queen: { state: 'covered', by: 1 },
        }),
        STRAIGHT,
      ),
    )
    expect(statusText(game, names)).toBe(
      'Player 1 pocketed 1 white. Player 1 wins board 5 and scores 5. Player 1 wins the match 25 to 12.',
    )
  })

  it('describes the aim', () => {
    expect(aimWords(0)).toBe('straight ahead')
    expect(aimWords(-16.5)).toBe('16.5° left')
    expect(aimWords(85)).toBe('85.0° right')
  })
})
