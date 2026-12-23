import { describe, expect, it } from 'vitest'
import { cards } from './cards'
import { BASE_DEAL, plays, position } from './fixtures'
import { collectTrick, nextHand, passCards, playCard, startHand } from './game'
import { linesFor } from './history'

const hands = position({ hands: BASE_DEAL }).hands
const said = (lines: ReturnType<typeof linesFor>) =>
  lines.map(({ text, speaker }) =>
    speaker ? `${speaker.name}/${speaker.side}: ${text}` : text,
  )

describe('Hearts history', () => {
  it('names the cards you passed and were given, and no others', () => {
    const start = startHand({ hands: BASE_DEAL })
    const after = passCards(start, [
      cards('4C 9C AC'),
      cards('5C 10C 2D'),
      cards('3C 6C JC'),
      cards('7C 8C QC'),
    ])
    expect(said(linesFor(start, after))).toEqual([
      'You/left: Passed 4♣, 9♣, A♣ to West',
      'East/right: Passed you 7♣, 8♣, Q♣',
    ])
  })

  it('logs each card, then who took the trick', () => {
    const start = position({ hands, trick: plays('N:3D E:5D'), turn: 0 })
    const yours = playCard(start, cards('8D')[0])
    expect(said(linesFor(start, yours))).toEqual(['You/left: 8♦'])
    const full = playCard(yours, cards('KD')[0])
    expect(said(linesFor(yours, full))).toEqual([
      'West/right: K♦',
      'West takes the trick (no points)',
    ])
    expect(linesFor(full, collectTrick(full))).toEqual([])
  })

  it('logs the scores of a hand, the result and the next hand', () => {
    const last = position({
      hands: [[], [], [], []],
      trickNumber: 12,
      phase: 'trick-complete',
      taken: [cards('2H 3H'), [], cards('QS'), []],
    })
    const scored = collectTrick(last)
    expect(said(linesFor(last, scored))).toEqual([
      'Hand 4: You 2, West 0, North 13, East 0',
    ])
    expect(said(linesFor(scored, nextHand(scored, Math.random)))).toEqual([
      'Hand 5',
    ])
    const near = { ...last, totals: [0, 50, 95, 20] }
    expect(said(linesFor(near, collectTrick(near)))).toEqual([
      'Hand 4: You 2, West 0, North 13, East 0',
      'You win with 2!',
    ])
  })
})
