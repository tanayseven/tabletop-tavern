import { describe, expect, it } from 'vitest'
import {
  destinations,
  fromSfen,
  gameFrom,
  newGame,
  promotionFor,
  squareAt as sq,
} from './game'
import { revive, shogi, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function seated(tossWinner = 0, side: 'sente' | 'gote' = 'sente'): OnlineState {
  const state = shogi.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return shogi.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

const move = (from: string, to: string, promote = false) => ({
  type: 'move',
  from: sq(from),
  to: sq(to),
  promote,
})

/** Sente (player 0) to move, with a gold in hand to drop on 5b for mate. */
function mateInOne(): OnlineState {
  return {
    ...seated(),
    game: gameFrom(fromSfen('4k4/9/4P4/9/9/9/9/9/4K4', 'sente', '-', 'sente')),
  }
}

describe('online shogi', () => {
  it('seats two players', () => {
    expect(shogi.seats).toEqual({ min: 2, max: 2 })
  })

  it('lets only the toss winner pick a side, and Sente moves first', () => {
    const state = shogi.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(shogi.toAct(state)).toEqual([1])
    expect(
      shogi.apply(state, 0, { type: 'side', side: 'sente' }, rng0),
    ).toBeNull()

    const next = shogi.apply(state, 1, { type: 'side', side: 'gote' }, rng0)!
    expect(next.sides).toEqual(['sente', 'gote'])
    // Player 1 chose Gote, so player 0 opens.
    expect(shogi.toAct(next)).toEqual([0])
  })

  it('refuses a second side choice, and moves before the sides are set', () => {
    expect(
      shogi.apply(seated(), 0, { type: 'side', side: 'gote' }, rng0),
    ).toBeNull()
    const fresh = shogi.init(2, rng0, {})
    expect(shogi.apply(fresh, 0, move('7g', '7f'), rng0)).toBeNull()
  })

  it('takes turns, describes each move, and refuses moves out of turn or against the rules', () => {
    let state = shogi.apply(seated(), 0, move('7g', '7f'), rng0)!
    expect(state).not.toBeNull()
    expect(state.last).toBe('Last move: Sente pawn 7g–7f.')
    expect(shogi.toAct(state)).toEqual([1])
    // Sente again, out of turn.
    expect(shogi.apply(state, 0, move('2g', '2f'), rng0)).toBeNull()
    // Gote, but a pawn steps one square, and there is nothing in hand.
    expect(shogi.apply(state, 1, move('3c', '3e'), rng0)).toBeNull()
    expect(
      shogi.apply(state, 1, { type: 'drop', drop: 'pawn', to: sq('5e') }, rng0),
    ).toBeNull()
    state = shogi.apply(state, 1, move('3c', '3d'), rng0)!
    expect(shogi.toAct(state)).toEqual([0])
  })

  it('rejects malformed actions', () => {
    const state = seated()
    for (const action of [
      null,
      'move',
      42,
      { type: 'move' },
      { type: 'move', from: sq('7g'), to: sq('7f') },
      { type: 'move', from: sq('7g'), to: sq('7f'), promote: 'no' },
      { type: 'move', from: -1, to: sq('7f'), promote: false },
      { type: 'move', from: sq('7g'), to: 81, promote: false },
      { type: 'move', from: 60.5, to: sq('7f'), promote: false },
      { type: 'drop', drop: 'king', to: sq('5e') },
      { type: 'drop', drop: 'pawn' },
      { type: 'side', side: 'black' },
      { type: 'again' },
      { type: 'resign' },
    ]) {
      expect(
        shogi.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('takes a drop, and a promotion only where one is allowed', () => {
    const silver: OnlineState = {
      ...seated(),
      game: gameFrom(fromSfen('8k/9/9/4S4/9/9/9/9/K8', 'sente', '-', 'gote')),
    }
    // Into the far zone a silver may promote or not.
    expect(shogi.apply(silver, 0, move('5d', '5c', true), rng0)).not.toBeNull()
    expect(shogi.apply(silver, 0, move('5d', '5c', false), rng0)).not.toBeNull()
    // Outside it, it may not.
    expect(shogi.apply(silver, 0, move('5d', '5e', true), rng0)).toBeNull()

    const state = shogi.apply(
      mateInOne(),
      0,
      { type: 'drop', drop: 'gold', to: sq('5b') },
      rng0,
    )!
    expect(state.last).toBe('Last move: Sente dropped a gold on 5b.')
  })

  it('ends on checkmate, then lets either player start again with the same sides', () => {
    const state = shogi.apply(
      mateInOne(),
      0,
      { type: 'drop', drop: 'gold', to: sq('5b') },
      rng0,
    )!
    expect(state.game.status).toEqual({
      kind: 'won',
      winner: 'sente',
      reason: 'checkmate',
    })
    expect(shogi.toAct(state)).toEqual([0, 1])
    expect(shogi.apply(state, 1, move('5a', '4a'), rng0)).toBeNull()

    const again = shogi.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame())
    expect(again.sides).toEqual(['sente', 'gote'])
    expect(again.last).toBe('')
    expect(shogi.toAct(again)).toEqual([0])
    expect(shogi.apply(again, 0, { type: 'again' }, rng0)).toBeNull()
  })

  it('has a computer that picks a side, plays legally, and leaves rematches to people', () => {
    const brain = shogi.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'very-easy',
      'easy',
      'medium',
      'hard',
    ])
    const fresh = shogi.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'easy', rng0)).toEqual({
      type: 'side',
      side: 'sente',
    })

    const state = shogi.apply(seated(), 0, move('7g', '7f'), rng0)!
    for (const level of brain.difficulties) {
      const action = brain.choose(state, 1, level.id, rng0)
      expect(shogi.apply(state, 1, action, rng0), level.id).not.toBeNull()
    }

    // Medium takes a mate in one, here a drop.
    expect(brain.choose(mateInOne(), 0, 'medium', rng0)).toEqual({
      type: 'drop',
      drop: 'gold',
      to: sq('5b'),
    })

    const over = shogi.apply(
      mateInOne(),
      0,
      { type: 'drop', drop: 'gold', to: sq('5b') },
      rng0,
    )!
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows watchers the same table as the players, as plain data', () => {
    const state = shogi.apply(seated(), 0, move('7g', '7f'), rng0)!
    const view = shogi.view(state, null)
    expect(view).toEqual(shogi.view(state, 0))
    expect('legal' in view.game).toBe(false)
    const wire = JSON.parse(JSON.stringify(view))
    expect(wire).toEqual(view)
  })

  it('revives a game that crossed the network, so the rules can read it', () => {
    const state = shogi.apply(seated(), 0, move('7g', '7f'), rng0)!
    const wire = JSON.parse(JSON.stringify(shogi.view(state, null)))
    const game = revive(wire.game)
    expect(game.legal).toEqual(state.game.legal)
    expect(destinations(game, sq('8b'))).toEqual(
      destinations(state.game, sq('8b')),
    )
    expect(promotionFor(game, sq('3c'), sq('3d'))).toBe('never')
    // A finished game has no moves left.
    const over = shogi.apply(
      mateInOne(),
      0,
      { type: 'drop', drop: 'gold', to: sq('5b') },
      rng0,
    )!
    expect(revive(JSON.parse(JSON.stringify(over.game))).legal).toEqual([])
  })
})
