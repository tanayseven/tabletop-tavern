import { describe, expect, it } from 'vitest'
import {
  gameFromFen,
  newGame,
  play,
  squareAt,
  type Game,
  type PromotionPiece,
} from './game'
import { changesFor } from './history'

function after(before: Game, text: string, promotion?: PromotionPiece) {
  const move = {
    from: squareAt(text.slice(0, 2)),
    to: squareAt(text.slice(2)),
    ...(promotion ? { promotion } : {}),
  }
  const next = play(before, move)
  expect(next, `${text} was refused`).not.toBe(before)
  return changesFor(before, move, next)
}

const textOf = (fen: string, move: string, promotion?: PromotionPiece) =>
  after(gameFromFen(fen), move, promotion).map((c) => c.text)

describe('chess history', () => {
  it('names the piece and both squares', () => {
    expect(after(newGame(), 'e2e4')).toEqual([
      { side: 'light', kind: 'move', text: 'Pawn e2–e4' },
    ])
  })

  it('says what was taken, in passing too, and when it gives check', () => {
    expect(textOf('4k3/8/8/8/4r3/8/8/4QK2 w - - 0 1', 'e1e4')).toEqual([
      'Queen e1–e4, takes rook, check',
    ])
    expect(textOf('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toEqual([
      'Pawn e5–d6, takes pawn in passing',
    ])
  })

  it('names castling on either side', () => {
    const fen = '4k3/7p/8/8/8/8/8/R3K2R w KQ - 0 1'
    expect(textOf(fen, 'e1g1')).toEqual(['Castles kingside'])
    expect(textOf(fen, 'e1c1')).toEqual(['Castles queenside'])
  })

  it('says what a pawn became', () => {
    expect(textOf('8/P7/8/8/8/2k5/8/4K3 w - - 0 1', 'a7a8', 'rook')).toEqual([
      'Pawn a7–a8, becomes a rook',
    ])
  })

  it('adds the result', () => {
    let game = newGame()
    for (const text of ['f2f3', 'e7e5', 'g2g4']) {
      const [from, to] = [text.slice(0, 2), text.slice(2)].map(squareAt)
      game = play(game, { from, to })
    }
    expect(after(game, 'd8h4')).toEqual([
      { side: 'dark', kind: 'move', text: 'Queen d8–h4' },
      { side: null, kind: 'result', text: 'Checkmate. Dark wins' },
    ])
    expect(textOf('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g6').at(-1)).toBe(
      'Stalemate — the game is a draw',
    )
  })
})
