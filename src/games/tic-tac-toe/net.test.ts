import { describe, expect, it } from 'vitest'
import { emptyBoard } from './board'
import { ticTacToe, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function marked(tossWinner = 0, mark: 'X' | 'O' = 'X'): OnlineState {
  const state = ticTacToe.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return ticTacToe.apply(state, tossWinner, { type: 'mark', mark }, rng0)!
}

function play(state: OnlineState, ...moves: [number, number][]): OnlineState {
  for (const [player, index] of moves) {
    const next = ticTacToe.apply(state, player, { type: 'place', index }, rng0)
    if (!next) throw new Error(`player ${player} can't play ${index}`)
    state = next
  }
  return state
}

describe('online Tic Tac Toe', () => {
  it('lets only the toss winner pick a mark, and that mark moves first', () => {
    const state = ticTacToe.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(ticTacToe.toAct(state)).toEqual([1])
    expect(
      ticTacToe.apply(state, 0, { type: 'mark', mark: 'X' }, rng0),
    ).toBeNull()

    const next = ticTacToe.apply(state, 1, { type: 'mark', mark: 'O' }, rng0)!
    expect(next.marks).toEqual(['X', 'O'])
    expect(next.board).toEqual(emptyBoard('O'))
    expect(ticTacToe.toAct(next)).toEqual([1])
  })

  it('refuses a second mark choice', () => {
    expect(
      ticTacToe.apply(marked(), 0, { type: 'mark', mark: 'O' }, rng0),
    ).toBeNull()
  })

  it('takes turns and refuses moves out of turn or onto taken cells', () => {
    let state = play(marked(), [0, 4])
    expect(ticTacToe.toAct(state)).toEqual([1])
    expect(
      ticTacToe.apply(state, 0, { type: 'place', index: 0 }, rng0),
    ).toBeNull()
    expect(
      ticTacToe.apply(state, 1, { type: 'place', index: 4 }, rng0),
    ).toBeNull()
    state = play(state, [1, 0])
    expect(state.board.cells[0]).toBe('O')
  })

  it('rejects malformed actions', () => {
    const state = marked()
    for (const action of [
      null,
      'place',
      { type: 'place' },
      { type: 'place', index: -1 },
      { type: 'place', index: 9 },
      { type: 'place', index: 1.5 },
      { type: 'mark', mark: 'Z' },
      { type: 'again' },
    ]) {
      expect(
        ticTacToe.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('counts wins and draws, and starts the next round on request', () => {
    // X (player 0) takes the top row.
    let state = play(marked(), [0, 0], [1, 3], [0, 1], [1, 4], [0, 2])
    expect(state.wins).toEqual([1, 0])
    expect(ticTacToe.toAct(state)).toEqual([0, 1])
    expect(
      ticTacToe.apply(state, 0, { type: 'place', index: 5 }, rng0),
    ).toBeNull()

    state = ticTacToe.apply(state, 1, { type: 'again' }, rng0)!
    expect(state.board).toEqual(emptyBoard('X'))
    expect(state.wins).toEqual([1, 0])

    state = play(
      state,
      [0, 0],
      [1, 1],
      [0, 2],
      [1, 4],
      [0, 3],
      [1, 5],
      [0, 7],
      [1, 6],
      [0, 8],
    )
    expect(state.draws).toBe(1)
  })

  it('has a computer that picks a mark, plays, and leaves rematches to people', () => {
    const brain = ticTacToe.computer!
    const fresh = ticTacToe.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'hard', rng0)).toEqual({
      type: 'mark',
      mark: 'X',
    })

    const state = play(marked(0, 'X'), [0, 0])
    const move = brain.choose(state, 1, 'hard', rng0)
    expect(ticTacToe.apply(state, 1, move, rng0)).not.toBeNull()

    const over = play(marked(), [0, 0], [1, 3], [0, 1], [1, 4], [0, 2])
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows everyone the same board', () => {
    const state = marked()
    expect(ticTacToe.view(state, 0)).toEqual(ticTacToe.view(state, null))
  })
})
