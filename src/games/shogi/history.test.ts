import { describe, expect, it } from 'vitest'
import { fromSfen, gameFrom, newGame, parseMove, play, type Game } from './game'
import { changesFor } from './history'

function after(before: Game, text: string) {
  const move = parseMove(text)
  const next = play(before, move)
  expect(next, `${text} was refused`).not.toBe(before)
  return changesFor(before, move, next)
}

describe('shogi history', () => {
  it('names the piece and both squares', () => {
    expect(after(newGame(), '7g7f')).toEqual([
      { side: 'sente', kind: 'move', text: 'Pawn 7g–7f' },
    ])
  })

  it('says what was taken, promotion and check', () => {
    let game = newGame()
    for (const text of ['7g7f', '3c3d']) game = play(game, parseMove(text))
    expect(after(game, '8h2b+')[0].text).toBe(
      'Bishop 8h–2b, takes bishop, promotes',
    )
  })

  it('names a drop, and adds the result', () => {
    const near = gameFrom(
      fromSfen('4k4/9/4P4/9/9/9/9/9/4K4', 'sente', 'G', 'sente'),
    )
    expect(after(near, 'G*5b')).toEqual([
      { side: 'sente', kind: 'move', text: 'Dropped a gold on 5b' },
      { side: null, kind: 'result', text: 'Checkmate — Sente wins' },
    ])
  })
})
