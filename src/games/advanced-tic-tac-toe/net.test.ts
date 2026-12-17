import { describe, expect, it } from 'vitest'
import type { Cell } from '../shared/grid3'
import { emptyGame, gameOf, legalMoves } from './game'
import { advancedTicTacToe as net, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function marked(tossWinner = 0, mark: 'X' | 'O' = 'X'): OnlineState {
  const state = net.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return net.apply(state, tossWinner, { type: 'mark', mark }, rng0)!
}

const won: Cell[] = ['X', 'X', 'X', null, null, null, null, null, null]

/** X (player 0) owns two top boards and is one cell from the third. */
function nearlyWon(): OnlineState {
  const empty = Array<Cell>(9).fill(null)
  const boards = Array.from({ length: 9 }, () => empty)
  boards[0] = won
  boards[1] = won
  boards[2] = ['X', 'X', null, 'O', 'O', null, null, null, null]
  boards[3] = ['O', null, null, null, null, null, null, null, null]
  return {
    ...marked(),
    game: gameOf({ boards, target: 2, turn: 'X', startingPlayer: 'X' }),
  }
}

describe('online Advanced Tic Tac Toe', () => {
  it('lets only the toss winner pick a mark, and that mark moves first', () => {
    const state = net.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(net.toAct(state)).toEqual([1])
    expect(net.apply(state, 0, { type: 'mark', mark: 'X' }, rng0)).toBeNull()
    const next = net.apply(state, 1, { type: 'mark', mark: 'O' }, rng0)!
    expect(next.marks).toEqual(['X', 'O'])
    expect(next.game).toEqual(emptyGame('O'))
    expect(net.toAct(next)).toEqual([1])
    expect(net.apply(next, 1, { type: 'mark', mark: 'X' }, rng0)).toBeNull()
  })

  it('refuses moves before the marks are chosen', () => {
    const state = net.init(2, rng0, {})
    expect(
      net.apply(state, 0, { type: 'place', board: 0, cell: 0 }, rng0),
    ).toBeNull()
  })

  it('takes turns and enforces the board you are sent to', () => {
    let state = marked()
    state = net.apply(state, 0, { type: 'place', board: 4, cell: 0 }, rng0)!
    expect(state.game.boards[4][0]).toBe('X')
    expect(net.toAct(state)).toEqual([1])
    // Out of turn.
    expect(
      net.apply(state, 0, { type: 'place', board: 0, cell: 1 }, rng0),
    ).toBeNull()
    // Player 1 was sent to the top-left board.
    expect(
      net.apply(state, 1, { type: 'place', board: 5, cell: 1 }, rng0),
    ).toBeNull()
    state = net.apply(state, 1, { type: 'place', board: 0, cell: 4 }, rng0)!
    expect(state.game.boards[0][4]).toBe('O')
    // Taken cell.
    expect(
      net.apply(state, 0, { type: 'place', board: 4, cell: 0 }, rng0),
    ).toBeNull()
  })

  it('rejects malformed actions', () => {
    const state = marked()
    for (const action of [
      null,
      7,
      'place',
      { type: 'place' },
      { type: 'place', board: 0 },
      { type: 'place', board: -1, cell: 0 },
      { type: 'place', board: 9, cell: 0 },
      { type: 'place', board: 0, cell: 9 },
      { type: 'place', board: 0.5, cell: 0 },
      { type: 'place', board: '0', cell: 0 },
      { type: 'mark', mark: 'Z' },
      { type: 'again' },
      { type: 'nope' },
    ]) {
      expect(net.apply(state, 0, action, rng0), JSON.stringify(action)).toBe(
        null,
      )
    }
  })

  it('counts a won match and starts the next one on request', () => {
    const state = net.apply(
      nearlyWon(),
      0,
      { type: 'place', board: 2, cell: 2 },
      rng0,
    )!
    expect(state.wins).toEqual([1, 0])
    expect(net.toAct(state)).toEqual([0, 1])
    expect(
      net.apply(state, 1, { type: 'place', board: 5, cell: 0 }, rng0),
    ).toBeNull()
    expect(net.computer!.choose(state, 1, 'hard', rng0)).toBeNull()

    const next = net.apply(state, 1, { type: 'again' }, rng0)!
    expect(next.game).toEqual(emptyGame('X'))
    expect(next.wins).toEqual([1, 0])
    expect(net.toAct(next)).toEqual([0])
  })

  it('has a computer that picks a mark and then legal moves', () => {
    const fresh = net.init(2, rng1, {})
    const mark = net.computer!.choose(fresh, 1, 'easy', rng0)
    const marked1 = net.apply(fresh, 1, mark, rng0)
    expect(marked1).not.toBeNull()

    let state = marked()
    state = net.apply(state, 0, { type: 'place', board: 4, cell: 4 }, rng0)!
    for (const level of net.computer!.difficulties) {
      const action = net.computer!.choose(state, 1, level.id, rng0) as {
        board: number
        cell: number
      }
      expect(legalMoves(state.game)).toContainEqual({
        board: action.board,
        cell: action.cell,
      })
      expect(net.apply(state, 1, action, rng0)).not.toBeNull()
    }
  })

  it('shows a watcher the whole board, as JSON', () => {
    const state = marked()
    const view = net.view(state, null)
    expect(view).toEqual(state)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
