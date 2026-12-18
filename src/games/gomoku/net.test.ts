import { describe, expect, it } from 'vitest'
import { CENTRE, emptyGame, fromMoves, parsePoint } from './game'
import { gomoku as net, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function chosen(
  tossWinner = 0,
  colour: 'black' | 'white' = 'black',
): OnlineState {
  const state = net.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return net.apply(state, tossWinner, { type: 'colour', colour }, rng0)!
}

const at = (name: string) => ({ type: 'place', index: parsePoint(name) })

describe('online Gomoku', () => {
  it('lets only the toss winner pick a colour, and Black moves first', () => {
    const state = net.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(net.toAct(state)).toEqual([1])
    expect(
      net.apply(state, 0, { type: 'colour', colour: 'black' }, rng0),
    ).toBeNull()
    const next = net.apply(state, 1, { type: 'colour', colour: 'white' }, rng0)!
    expect(next.colours).toEqual(['black', 'white'])
    expect(next.game).toEqual(emptyGame())
    // Black is player 0, who didn't win the toss.
    expect(net.toAct(next)).toEqual([0])
    expect(
      net.apply(next, 1, { type: 'colour', colour: 'black' }, rng0),
    ).toBeNull()
  })

  it('refuses moves before the colours are chosen', () => {
    expect(net.apply(net.init(2, rng0, {}), 0, at('H8'), rng0)).toBeNull()
  })

  it('takes turns and refuses moves out of turn or onto taken points', () => {
    let state = chosen()
    expect(net.apply(state, 1, at('H8'), rng0)).toBeNull()
    state = net.apply(state, 0, at('H8'), rng0)!
    expect(state.game.cells[CENTRE]).toBe('black')
    expect(net.toAct(state)).toEqual([1])
    expect(net.apply(state, 0, at('H9'), rng0)).toBeNull()
    expect(net.apply(state, 1, at('H8'), rng0)).toBeNull()
    state = net.apply(state, 1, at('H9'), rng0)!
    expect(state.game.cells[parsePoint('H9')]).toBe('white')
  })

  it('rejects malformed actions', () => {
    const state = chosen()
    for (const action of [
      null,
      'place',
      [],
      { type: 'place' },
      { type: 'place', index: -1 },
      { type: 'place', index: 225 },
      { type: 'place', index: 2.5 },
      { type: 'place', index: '112' },
      { type: 'colour', colour: 'red' },
      { type: 'again' },
    ]) {
      expect(net.apply(state, 0, action, rng0), JSON.stringify(action)).toBe(
        null,
      )
    }
  })

  it('counts a win and starts the next round on request', () => {
    // Black (player 0) is one stone from five across.
    const state: OnlineState = {
      ...chosen(),
      game: fromMoves('A1 A3 B1 B3 C1 C3 D1 D3'),
    }
    const won = net.apply(state, 0, at('E1'), rng0)!
    expect(won.game.status.kind).toBe('won')
    expect(won.wins).toEqual([1, 0])
    expect(net.toAct(won)).toEqual([0, 1])
    expect(net.apply(won, 1, at('H8'), rng0)).toBeNull()
    expect(net.computer!.choose(won, 1, 'hard', rng0)).toBeNull()

    const next = net.apply(won, 1, { type: 'again' }, rng0)!
    expect(next.game).toEqual(emptyGame())
    expect(next.colours).toEqual(['black', 'white'])
    expect(net.toAct(next)).toEqual([0])
  })

  it('has a computer that takes Black and then plays legal points', () => {
    const fresh = net.init(2, rng1, {})
    const pick = net.computer!.choose(fresh, 1, 'easy', rng0)
    expect(pick).toEqual({ type: 'colour', colour: 'black' })
    let state = net.apply(fresh, 1, pick, rng0)!
    expect(net.toAct(state)).toEqual([1])
    for (const level of net.computer!.difficulties) {
      state = chosen(0, 'white')
      const action = net.computer!.choose(state, 1, level.id, rng0)
      expect(net.apply(state, 1, action, rng0), level.id).not.toBeNull()
    }
    // And blocks an obvious four.
    state = { ...chosen(), game: fromMoves('A1 H8 B1 H9 C1 H10 D1') }
    expect(net.computer!.choose(state, 1, 'easy', rng0)).toEqual(at('E1'))
  })

  it('shows a watcher the whole board, as JSON', () => {
    const state = net.apply(chosen(), 0, at('H8'), rng0)!
    const view = net.view(state, null)
    expect(view).toEqual(state)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
