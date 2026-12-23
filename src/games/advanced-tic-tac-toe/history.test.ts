import { describe, expect, it } from 'vitest'
import type { Cell, Player } from '../shared/grid3'
import { emptyGame, gameOf, play, type Game } from './game'
import { changesBetween } from './history'

/** One 9-character string per small board, `.` for an empty cell. */
function game(specs: readonly string[], turn: Player): Game {
  const boards = specs.map((s) =>
    [...s].map((c): Cell => (c === 'X' || c === 'O' ? c : null)),
  )
  return gameOf({ boards, target: null, turn })
}

const EMPTY = '.........'
const WON = 'XXX......'
const FULL = 'XOXXOOOXX'

function after(before: Game, board: number, cell: number) {
  return changesBetween(before, play(before, { board, cell }))
}

describe('advanced tic tac toe history', () => {
  it('names the board and the cell', () => {
    expect(after(emptyGame('O'), 4, 0)).toEqual([
      { side: 'O', kind: 'move', text: 'Centre board: top-left' },
    ])
  })

  it('says when a move settles a small board', () => {
    const others = Array<string>(8).fill(EMPTY)
    const winning = after(game(['XX.......', ...others], 'X'), 0, 2)
    expect(winning.map((c) => c.text)).toEqual([
      'Top-left board: top-right, wins the board',
    ])
    const filling = after(game(['XOXXOOOX.', ...others], 'X'), 0, 8)
    expect(filling.map((c) => c.text)).toEqual([
      'Top-left board: bottom-right, board drawn',
    ])
  })

  it('gives the result of the match', () => {
    const rest = Array<string>(6).fill(EMPTY)
    const won = after(game([WON, WON, 'XX.......', ...rest], 'X'), 2, 2)
    expect(won.at(-1)).toEqual({
      side: null,
      kind: 'result',
      text: 'X wins the match',
    })
    const full = Array<string>(8).fill(FULL)
    const drawn = after(game([...full, 'XOXXOOOX.'], 'X'), 8, 8)
    expect(drawn.at(-1)?.text).toBe("It's a draw")
  })

  it('says nothing about a refused move', () => {
    const before = play(emptyGame(), { board: 4, cell: 0 })
    expect(after(before, 5, 0)).toEqual([])
  })
})
