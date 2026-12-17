import { describe, expect, it } from 'vitest'
import { newGame, replay, status } from './game'
import { DRAW, END_OWN_ROW } from './fixtures'
import { mancala, playerOf, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

/** Order chosen so the bottom row (player 0) sows first. */
function ordered(): OnlineState {
  const state = mancala.init(2, rng0, {})
  return mancala.apply(state, 0, { type: 'order', first: true }, rng0)!
}

/** Plays holes in order, each by whoever's turn it is. */
function sow(state: OnlineState, ...holes: number[]): OnlineState {
  for (const hole of holes) {
    const player = playerOf(state.game.turn)
    const next = mancala.apply(state, player, { type: 'sow', hole }, rng0)
    if (!next) throw new Error(`player ${player} can't sow ${hole}`)
    state = next
  }
  return state
}

describe('online Mancala', () => {
  it('lets only the toss winner choose the order', () => {
    const state = mancala.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(mancala.toAct(state)).toEqual([1])
    expect(
      mancala.apply(state, 0, { type: 'order', first: true }, rng0),
    ).toBeNull()
    expect(mancala.apply(state, 1, { type: 'sow', hole: 7 }, rng0)).toBeNull()

    // Player 1 (the top row) chooses to go second, so the bottom row starts.
    const next = mancala.apply(state, 1, { type: 'order', first: false }, rng0)!
    expect(next.game).toEqual(newGame('bottom'))
    expect(mancala.toAct(next)).toEqual([0])
    expect(
      mancala.apply(next, 1, { type: 'order', first: true }, rng0),
    ).toBeNull()

    const first = mancala.apply(state, 1, { type: 'order', first: true }, rng0)!
    expect(first.game.turn).toBe('top')
    expect(mancala.toAct(first)).toEqual([1])
  })

  it('takes turns, refusing the other row, empty pits and stores', () => {
    let state = ordered()
    expect(mancala.apply(state, 1, { type: 'sow', hole: 7 }, rng0)).toBeNull()
    expect(mancala.apply(state, 0, { type: 'sow', hole: 7 }, rng0)).toBeNull()
    expect(mancala.apply(state, 0, { type: 'sow', hole: 6 }, rng0)).toBeNull()
    state = sow(state, 0)
    expect(mancala.toAct(state)).toEqual([1])
    expect(mancala.apply(state, 0, { type: 'sow', hole: 1 }, rng0)).toBeNull()
    state = sow(state, 7)
    // Pit 0 is empty now.
    expect(mancala.apply(state, 0, { type: 'sow', hole: 0 }, rng0)).toBeNull()
  })

  it('keeps the turn after a sowing that ends in the store', () => {
    // Four seeds from the bottom row's pit 3 land the last in the store.
    const state = sow(ordered(), 2)
    expect(state.game.lastMove?.extraTurn).toBe(true)
    expect(mancala.toAct(state)).toEqual([0])
  })

  it('rejects malformed actions', () => {
    const state = ordered()
    for (const action of [
      null,
      'sow',
      { type: 'sow' },
      { type: 'sow', hole: -1 },
      { type: 'sow', hole: 14 },
      { type: 'sow', hole: 1.5 },
      { type: 'sow', hole: '1' },
      { type: 'order', first: 'yes' },
      { type: 'order', first: true },
      { type: 'again' },
    ]) {
      expect(
        mancala.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('counts wins and draws, and starts the next round on request', () => {
    const won = sow(ordered(), ...END_OWN_ROW, 5)
    const result = status(won.game)
    expect(result.kind).toBe('won')
    const winner = result.kind === 'won' ? playerOf(result.winner) : -1
    expect(won.wins[winner]).toBe(1)
    expect(mancala.toAct(won)).toEqual([0, 1])
    expect(mancala.apply(won, 0, { type: 'sow', hole: 0 }, rng0)).toBeNull()

    const again = mancala.apply(won, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame('bottom'))
    expect(again.wins).toEqual(won.wins)

    const drawn = sow(ordered(), ...DRAW, 5)
    expect(drawn.game).toEqual(replay([...DRAW, 5]))
    expect(drawn.draws).toBe(1)
  })

  it('has the computer go first, sow a legal pit, and stop once over', () => {
    const fresh = mancala.init(2, rng1, {})
    const order = mancala.computer!.choose(fresh, 1, 'hard', rng0)
    const started = mancala.apply(fresh, 1, order, rng0)!
    expect(started.game.turn).toBe('top')

    for (const difficulty of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      const move = mancala.computer!.choose(started, 1, difficulty, rng0)
      expect(mancala.apply(started, 1, move, rng0), difficulty).not.toBeNull()
    }

    const won = sow(ordered(), ...END_OWN_ROW, 5)
    expect(mancala.computer!.choose(won, 1, 'hard', rng0)).toBeNull()
  })

  it('shows a watcher the whole board', () => {
    const state = sow(ordered(), 0)
    const view = mancala.view(state, null)
    expect(view.game.holes).toEqual(state.game.holes)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
