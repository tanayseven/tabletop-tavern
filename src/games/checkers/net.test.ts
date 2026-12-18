import { describe, expect, it } from 'vitest'
import { fromDiagram, newGame, parseSquare as sq } from './game'
import { checkers, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

const EMPTY = '........'

function seated(tossWinner = 0, side: 'dark' | 'light' = 'dark'): OnlineState {
  const state = checkers.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return checkers.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

const move = (from: string, ...path: string[]) => ({
  type: 'move',
  from: sq(from),
  path: path.map(sq),
})

/**
 * Dark (player 0) to move, with one jump left to take Light's last piece:
 * e5 over d4 to c3. Dark moves down the board.
 */
function lastJump(): OnlineState {
  return {
    ...seated(),
    game: fromDiagram([
      EMPTY,
      EMPTY,
      EMPTY,
      '....d...', // e5
      '...l....', // d4
      EMPTY,
      EMPTY,
      EMPTY,
    ]),
  }
}

describe('online checkers', () => {
  it('seats two players', () => {
    expect(checkers.seats).toEqual({ min: 2, max: 2 })
  })

  it('lets only the toss winner pick a side, and Dark moves first', () => {
    const state = checkers.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(checkers.toAct(state)).toEqual([1])
    expect(
      checkers.apply(state, 0, { type: 'side', side: 'dark' }, rng0),
    ).toBeNull()

    const next = checkers.apply(
      state,
      1,
      { type: 'side', side: 'light' },
      rng0,
    )!
    expect(next.sides).toEqual(['dark', 'light'])
    // Player 1 chose Light, so player 0 opens.
    expect(checkers.toAct(next)).toEqual([0])
  })

  it('refuses a second side choice, and moves before the sides are set', () => {
    expect(
      checkers.apply(seated(), 0, { type: 'side', side: 'light' }, rng0),
    ).toBeNull()
    const fresh = checkers.init(2, rng0, {})
    expect(checkers.apply(fresh, 0, move('f6', 'e5'), rng0)).toBeNull()
  })

  it('takes turns, and refuses moves out of turn or against the rules', () => {
    let state = checkers.apply(seated(), 0, move('f6', 'e5'), rng0)!
    expect(state).not.toBeNull()
    expect(checkers.toAct(state)).toEqual([1])
    // Dark again, out of turn.
    expect(checkers.apply(state, 0, move('d6', 'c5'), rng0)).toBeNull()
    // Light, but a man moves one square diagonally forwards.
    expect(checkers.apply(state, 1, move('c3', 'a5'), rng0)).toBeNull()
    expect(checkers.apply(state, 1, move('c3', 'c4'), rng0)).toBeNull()
    state = checkers.apply(state, 1, move('c3', 'd4'), rng0)!
    expect(checkers.toAct(state)).toEqual([0])
  })

  it('rejects malformed actions', () => {
    const state = seated()
    for (const action of [
      null,
      'move',
      42,
      { type: 'move' },
      { type: 'move', from: sq('c3') },
      { type: 'move', from: sq('c3'), path: [] },
      { type: 'move', from: sq('c3'), path: sq('d4') },
      { type: 'move', from: -1, path: [sq('d4')] },
      { type: 'move', from: sq('c3'), path: [64] },
      { type: 'move', from: sq('c3'), path: [27.5] },
      { type: 'move', from: sq('c3'), path: Array(17).fill(sq('d4')) },
      { type: 'side', side: 'red' },
      { type: 'again' },
      { type: 'resign' },
    ]) {
      expect(
        checkers.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('takes a multi-jump whole, and refuses it cut short', () => {
    // Dark on a7 can jump b6 to c5, then d4 to e3.
    const state: OnlineState = {
      ...seated(),
      game: fromDiagram([
        EMPTY,
        'd.......', // a7
        '.l......', // b6
        EMPTY,
        '...l....', // d4
        EMPTY,
        '.......l', // h2, so Light still has a piece left
        EMPTY,
      ]),
    }
    expect(checkers.apply(state, 0, move('a7', 'c5'), rng0)).toBeNull()
    const next = checkers.apply(state, 0, move('a7', 'c5', 'e3'), rng0)!
    expect(next.game.board[sq('e3')]).toEqual({ side: 'dark', king: false })
    expect(next.game.board[sq('b6')]).toBeNull()
    expect(next.game.board[sq('d4')]).toBeNull()
  })

  it('ends when a side is out of pieces, keeps score, and lets either player start again', () => {
    const state = checkers.apply(lastJump(), 0, move('e5', 'c3'), rng0)!
    expect(state.wins).toEqual([1, 0])
    expect(checkers.toAct(state)).toEqual([0, 1])
    expect(checkers.apply(state, 0, move('c3', 'b2'), rng0)).toBeNull()

    const again = checkers.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame())
    expect(again.sides).toEqual(['dark', 'light'])
    expect(again.wins).toEqual([1, 0])
    expect(checkers.toAct(again)).toEqual([0])
    // Play Again only once the game is over.
    expect(checkers.apply(again, 0, { type: 'again' }, rng0)).toBeNull()
  })

  it('has a computer that picks a side, plays legally, and leaves rematches to people', () => {
    const brain = checkers.computer!
    expect(brain.difficulties.length).toBeGreaterThan(0)
    const fresh = checkers.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'easy', rng0)).toEqual({
      type: 'side',
      side: 'dark',
    })

    const state = checkers.apply(seated(), 0, move('f6', 'e5'), rng0)!
    for (const level of brain.difficulties) {
      const action = brain.choose(state, 1, level.id, rng0)
      expect(checkers.apply(state, 1, action, rng0), level.id).not.toBeNull()
    }

    // It completes the forced jump itself.
    const jump = brain.choose(lastJump(), 0, 'very-easy', rng0)
    expect(jump).toEqual(move('e5', 'c3'))

    const over = checkers.apply(lastJump(), 0, move('e5', 'c3'), rng0)!
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows watchers the same board as the players, as plain data', () => {
    const state = checkers.apply(seated(), 0, move('f6', 'e5'), rng0)!
    expect(checkers.view(state, null)).toEqual(checkers.view(state, 0))
    const wire = JSON.parse(JSON.stringify(checkers.view(state, null)))
    expect(wire).toEqual(state)
  })
})
