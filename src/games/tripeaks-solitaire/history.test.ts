import { describe, expect, it } from 'vitest'
import { cardFromCode } from './cards'
import { dealGame, turnStock } from './game'
import { endText, moveText } from './history'

const game = dealGame(1, true)
const card = cardFromCode('7C')

describe('TriPeaks history', () => {
  it('names the card and what it scored', () => {
    expect(moveText({ kind: 'played', game, card, points: 3, bonus: 0 })).toBe(
      '7 of clubs, +3',
    )
    expect(moveText({ kind: 'played', game, card, points: 4, bonus: 15 })).toBe(
      '7 of clubs, +4. Peak cleared, +15',
    )
  })

  it('names a turned card, and logs nothing for a refusal', () => {
    expect(moveText(turnStock(game))).toMatch(/^Turned \w+ of \w+$/)
    expect(moveText({ kind: 'refused', game, reason: 'face-down' })).toBeNull()
  })

  it('says how it ended', () => {
    expect(endText(game)).toBeNull()
    expect(endText({ ...game, result: 'won', score: 90, stockBonus: 10 })).toBe(
      'Won with 90 points, 10 of them for the stock',
    )
    expect(
      endText({ ...game, result: 'lost', score: 1, peaksCleared: 2 }),
    ).toBe('No moves left: 1 point, 2 of 3 peaks')
  })
})
