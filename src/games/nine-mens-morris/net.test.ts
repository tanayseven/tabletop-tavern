import { describe, expect, it } from 'vitest'
import { gameOf, newGame, pointOf } from './game'
import { nineMensMorris as morris, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

/** A game with sides chosen: player 0 is Light unless the toss says otherwise. */
function sided(tossWinner = 0, side: 'light' | 'dark' = 'light'): OnlineState {
  const state = morris.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return morris.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

const place = (name: string) => ({
  type: 'step',
  step: { kind: 'place', to: pointOf(name) },
})
const remove = (name: string) => ({
  type: 'step',
  step: { kind: 'remove', at: pointOf(name) },
})

/** Light (player 0) one placement from a mill that leaves Dark two pieces. */
function nearWin(): OnlineState {
  return {
    ...sided(),
    game: gameOf({
      light: ['a7', 'd7'],
      dark: ['a1', 'd1', 'g1'],
      hand: { light: 1 },
    }),
  }
}

describe('online Nine Men’s Morris', () => {
  it('lets only the toss winner pick a side, and Light places first', () => {
    const state = morris.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(morris.toAct(state)).toEqual([1])
    expect(
      morris.apply(state, 0, { type: 'side', side: 'light' }, rng0),
    ).toBeNull()
    expect(morris.apply(state, 1, place('d7'), rng0)).toBeNull()

    const next = morris.apply(state, 1, { type: 'side', side: 'dark' }, rng0)!
    expect(next.sides).toEqual(['light', 'dark'])
    // Player 1 picked Dark, so player 0 (Light) places first.
    expect(morris.toAct(next)).toEqual([0])
    expect(
      morris.apply(next, 1, { type: 'side', side: 'light' }, rng0),
    ).toBeNull()
  })

  it('takes turns and refuses steps out of turn or onto taken points', () => {
    let state = morris.apply(sided(), 0, place('d7'), rng0)!
    expect(state.game.board[pointOf('d7')]).toBe('light')
    expect(morris.toAct(state)).toEqual([1])
    expect(morris.apply(state, 0, place('a7'), rng0)).toBeNull()
    expect(morris.apply(state, 1, place('d7'), rng0)).toBeNull()
    state = morris.apply(state, 1, place('a7'), rng0)!
    expect(state.game.board[pointOf('a7')]).toBe('dark')
  })

  it('rejects malformed actions', () => {
    const state = sided()
    for (const action of [
      null,
      'step',
      { type: 'step' },
      { type: 'step', step: { kind: 'place' } },
      { type: 'step', step: { kind: 'place', to: -1 } },
      { type: 'step', step: { kind: 'place', to: 24 } },
      { type: 'step', step: { kind: 'place', to: 1.5 } },
      { type: 'step', step: { kind: 'move', from: 0, to: 1 } },
      { type: 'step', step: { kind: 'remove', at: 0 } },
      { type: 'step', step: { kind: 'jump', to: 0 } },
      { type: 'side', side: 'light' },
      { type: 'side', side: 'red' },
      { type: 'again' },
    ]) {
      expect(
        morris.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('keeps the turn for the removal after a mill, then ends the game', () => {
    let state = morris.apply(nearWin(), 0, place('g7'), rng0)!
    expect(state.game.pendingRemoval).toBe(true)
    expect(morris.toAct(state)).toEqual([0])
    // Only a Dark piece may go.
    expect(morris.apply(state, 0, remove('a7'), rng0)).toBeNull()
    expect(morris.apply(state, 1, remove('a1'), rng0)).toBeNull()

    state = morris.apply(state, 0, remove('a1'), rng0)!
    expect(state.game.result).toEqual({
      kind: 'won',
      winner: 'light',
      reason: 'reduced',
    })
    expect(state.wins).toEqual([1, 0])
    expect(morris.toAct(state)).toEqual([0, 1])
    expect(morris.apply(state, 1, place('d4'), rng0)).toBeNull()

    // Either player starts the next round, sides kept.
    const again = morris.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame())
    expect(again.sides).toEqual(['light', 'dark'])
    expect(again.wins).toEqual([1, 0])
    expect(morris.toAct(again)).toEqual([0])
  })

  it('gives the computer a side, then a legal step, then nothing once over', () => {
    const fresh = morris.init(2, rng1, {})
    const pick = morris.computer!.choose(fresh, 1, 'easy', rng0)
    expect(morris.apply(fresh, 1, pick, rng0)).not.toBeNull()

    // Dark (player 1) is the computer and Light has placed.
    let state = morris.apply(sided(0, 'light'), 0, place('d7'), rng0)!
    for (const difficulty of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      const step = morris.computer!.choose(state, 1, difficulty, rng0)
      expect(morris.apply(state, 1, step, rng0), difficulty).not.toBeNull()
    }

    // Through a mill: the step, then the removal as a second call.
    state = nearWin()
    const step = morris.computer!.choose(state, 0, 'hard', rng0)
    state = morris.apply(state, 0, step, rng0)!
    expect(state.game.pendingRemoval).toBe(true)
    const removal = morris.computer!.choose(state, 0, 'hard', rng0)
    state = morris.apply(state, 0, removal, rng0)!
    expect(state.game.result.kind).toBe('won')
    expect(morris.computer!.choose(state, 0, 'hard', rng0)).toBeNull()
  })

  it('shows a watcher the whole board, without the repetition history', () => {
    const state = morris.apply(sided(), 0, place('d7'), rng0)!
    const view = morris.view(state, null)
    expect(view.game.board).toEqual(state.game.board)
    expect(view.game.history).toBeNull()
    expect(view.sides).toEqual(['light', 'dark'])
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
