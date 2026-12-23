import { describe, expect, it } from 'vitest'
import { gameFrom, newGame, play, pointAt, type Game } from './game'
import { changesFor } from './history'

function after(before: Game, text: string) {
  const [from, to] = text.split('-').map(pointAt)
  const next = play(before, { from, to })
  expect(next, `${text} was refused`).not.toBe(before)
  return changesFor(before, { from, to }, next)
}

describe('xiangqi history', () => {
  it('names the piece and both points', () => {
    expect(after(newGame(), 'h3-e3')).toEqual([
      { side: 'red', kind: 'move', text: 'Cannon h3–e3' },
    ])
  })

  it('says what was taken, and when it gives check', () => {
    const texts = after(newGame(), 'h3-h10').map((c) => c.text)
    expect(texts).toEqual(['Cannon h3–h10, takes horse'])
    const open = gameFrom({ d1: 'G', a5: 'R', f10: 'g', i7: 's' }, 'red')
    expect(after(open, 'a5-f5')[0].text).toBe('Chariot a5–f5, check')
  })

  it('adds the result', () => {
    const near = gameFrom(
      { d1: 'G', a1: 'R', e8: 'S', e10: 'g', f10: 'a' },
      'red',
    )
    expect(after(near, 'a1-a10').at(-1)).toEqual({
      side: null,
      kind: 'result',
      text: 'Checkmate. Red wins',
    })
  })
})
