import { describe, expect, it } from 'vitest'
import { gameFromFen, kingSquare, newGame, squareAt } from './game'
import { chess, revive, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function seated(tossWinner = 0, side: 'light' | 'dark' = 'light'): OnlineState {
  const state = chess.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return chess.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

/** Plays moves like "e2e4" for whoever is to move. */
function play(state: OnlineState, ...moves: [number, string][]): OnlineState {
  for (const [player, text] of moves) {
    const action = {
      type: 'move',
      from: squareAt(text.slice(0, 2)),
      to: squareAt(text.slice(2, 4)),
    }
    const next = chess.apply(state, player, action, rng0)
    if (!next) throw new Error(`player ${player} can't play ${text}`)
    state = next
  }
  return state
}

describe('online chess', () => {
  it('seats two players', () => {
    expect(chess.seats).toEqual({ min: 2, max: 2 })
  })

  it('lets only the toss winner pick a side, and Light moves first', () => {
    const state = chess.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(chess.toAct(state)).toEqual([1])
    expect(chess.apply(state, 0, { type: 'side', side: 'light' }, rng0)).toBe(
      null,
    )

    const next = chess.apply(state, 1, { type: 'side', side: 'dark' }, rng0)!
    expect(next.sides).toEqual(['light', 'dark'])
    // Player 1 chose Dark, so player 0 opens.
    expect(chess.toAct(next)).toEqual([0])
  })

  it('refuses a second side choice and moves before the sides are set', () => {
    expect(
      chess.apply(seated(), 0, { type: 'side', side: 'dark' }, rng0),
    ).toBeNull()
    const fresh = chess.init(2, rng0, {})
    expect(
      chess.apply(fresh, 0, { type: 'move', from: 12, to: 28 }, rng0),
    ).toBeNull()
  })

  it('takes turns and refuses moves out of turn or against the rules', () => {
    let state = play(seated(), [0, 'e2e4'])
    expect(chess.toAct(state)).toEqual([1])
    // Light again, out of turn.
    expect(
      chess.apply(
        state,
        0,
        { type: 'move', from: squareAt('d2'), to: squareAt('d4') },
        rng0,
      ),
    ).toBeNull()
    // Dark, but a pawn can't jump three squares.
    expect(
      chess.apply(
        state,
        1,
        { type: 'move', from: squareAt('e7'), to: squareAt('e4') },
        rng0,
      ),
    ).toBeNull()
    state = play(state, [1, 'e7e5'])
    expect(chess.toAct(state)).toEqual([0])
  })

  it('rejects malformed actions', () => {
    const state = seated()
    for (const action of [
      null,
      'move',
      42,
      { type: 'move' },
      { type: 'move', from: 12 },
      { type: 'move', from: -1, to: 20 },
      { type: 'move', from: 12, to: 64 },
      { type: 'move', from: 12.5, to: 28 },
      { type: 'move', from: 12, to: 28, promotion: 'king' },
      { type: 'side', side: 'red' },
      { type: 'again' },
      { type: 'resign' },
    ]) {
      expect(
        chess.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('needs a promotion choice on the far row, and takes one', () => {
    const state: OnlineState = {
      ...seated(),
      game: gameFromFen('7k/P7/8/8/8/8/8/4K3 w - - 0 1'),
    }
    const from = squareAt('a7')
    const to = squareAt('a8')
    expect(chess.apply(state, 0, { type: 'move', from, to }, rng0)).toBeNull()
    const next = chess.apply(
      state,
      0,
      { type: 'move', from, to, promotion: 'knight' },
      rng0,
    )!
    expect(next.game.position.board[to]).toEqual({
      side: 'light',
      type: 'knight',
    })
  })

  it('ends on checkmate, then lets either player start again with the same sides', () => {
    // Fool's mate: Dark (player 1) mates.
    const state = play(
      seated(),
      [0, 'f2f3'],
      [1, 'e7e5'],
      [0, 'g2g4'],
      [1, 'd8h4'],
    )
    expect(chess.toAct(state)).toEqual([0, 1])
    expect(
      chess.apply(
        state,
        0,
        { type: 'move', from: squareAt('a2'), to: squareAt('a3') },
        rng0,
      ),
    ).toBeNull()

    const again = chess.apply(state, 0, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame())
    expect(again.sides).toEqual(['light', 'dark'])
    expect(chess.toAct(again)).toEqual([0])
  })

  it('has a computer that picks a side, plays legally, and leaves rematches to people', () => {
    const brain = chess.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'very-easy',
      'easy',
      'medium',
      'hard',
    ])
    const fresh = chess.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'easy', rng0)).toEqual({
      type: 'side',
      side: 'light',
    })

    const state = play(seated(0, 'light'), [0, 'e2e4'])
    for (const level of brain.difficulties) {
      const move = brain.choose(state, 1, level.id, rng0)
      expect(chess.apply(state, 1, move, rng0), level.id).not.toBeNull()
    }

    const over = play(
      seated(),
      [0, 'f2f3'],
      [1, 'e7e5'],
      [0, 'g2g4'],
      [1, 'd8h4'],
    )
    expect(brain.choose(over, 0, 'hard', rng0)).toBeNull()
  })

  it('shows watchers the same board as the players, as plain data', () => {
    const state = play(seated(), [0, 'e2e4'])
    expect(chess.view(state, null)).toEqual(chess.view(state, 0))
    const wire = JSON.parse(JSON.stringify(chess.view(state, null)))
    expect(wire).toEqual(state)
  })

  it('revives a game that crossed the network, so the rules can read it', () => {
    const wire = JSON.parse(JSON.stringify(newGame()))
    // A copied king is not the rules' king.
    expect(kingSquare(wire.position.board, 'light')).toBe(-1)
    expect(kingSquare(revive(wire).position.board, 'light')).toBe(
      squareAt('e1'),
    )
  })
})
