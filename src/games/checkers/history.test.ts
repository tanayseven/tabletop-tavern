import { describe, expect, it } from 'vitest'
import {
  fromDiagram,
  legalMoves,
  newGame,
  play,
  squareName,
  type Game,
} from './game'
import { changesFor } from './history'

const EMPTY_ROW = '........'

/** Plays the only legal move that ends on `to`. */
function after(before: Game, to: string) {
  const [move, ...rest] = legalMoves(before).filter(
    (m) => squareName(m.path[m.path.length - 1]) === to,
  )
  expect(rest).toEqual([])
  return changesFor(before, move, play(before, move))
}

describe('checkers history', () => {
  it('gives both squares of a step', () => {
    const before = newGame()
    const move = legalMoves(before)[0]
    const route = `${squareName(move.from)}–${squareName(move.path[0])}`
    expect(changesFor(before, move, play(before, move))).toEqual([
      { side: 'dark', kind: 'move', text: route },
    ])
  })

  it('makes one entry of a multi-jump', () => {
    const before = fromDiagram([
      '.d......', // b8
      '......d.', // g7
      '.....l..', // f6
      EMPTY_ROW,
      '...l....', // d4
      EMPTY_ROW,
      '.......l', // h2
      EMPTY_ROW,
    ])
    expect(after(before, 'c3').map((c) => c.text)).toEqual([
      'g7–e5–c3, takes 2',
    ])
  })

  it('says when a man is crowned, and who won', () => {
    const before = fromDiagram([
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      EMPTY_ROW,
      '..d.....', // c3
      '...l....', // d2
      EMPTY_ROW,
    ])
    expect(after(before, 'e1')).toEqual([
      { side: 'dark', kind: 'move', text: 'c3–e1, takes 1, crowned' },
      {
        side: null,
        kind: 'result',
        text: 'Dark wins. Light has no pieces left',
      },
    ])
  })
})
