import { describe, expect, it } from 'vitest'
import { newGame, squareAt, type Side } from './game'
import { reversi, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

/** Player 0 holds `side`; the toss winner is player 0. */
function sided(side: Side = 'dark'): OnlineState {
  const state = reversi.init(2, rng0, {})
  return reversi.apply(state, 0, { type: 'side', side }, rng0)!
}

/** Plays squares by name, each by whichever player holds the side to move. */
function playAll(state: OnlineState, moves: string): OnlineState {
  for (const name of moves.split(' ')) {
    const player = reversi.toAct(state)[0]
    const square = squareAt(name)
    const next = reversi.apply(state, player, { type: 'place', square }, rng0)
    if (!next) throw new Error(`player ${player} can't play ${name}`)
    state = next
  }
  return state
}

/** Dark wipes Light out in nine moves. */
const WIPE_OUT = 'd3 c3 b3 d2 e1 d6 d7 e3 f4'

describe('online Reversi', () => {
  it('lets only the toss winner pick a side, and Dark always moves first', () => {
    const state = reversi.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(reversi.toAct(state)).toEqual([1])
    expect(
      reversi.apply(state, 0, { type: 'side', side: 'dark' }, rng0),
    ).toBeNull()

    const next = reversi.apply(state, 1, { type: 'side', side: 'light' }, rng0)!
    expect(next.sides).toEqual(['dark', 'light'])
    expect(next.game).toEqual(newGame())
    // Player 0 holds Dark, so they open even though they lost the toss.
    expect(reversi.toAct(next)).toEqual([0])
  })

  it('refuses a second side choice and moves before the choice', () => {
    expect(
      reversi.apply(sided(), 0, { type: 'side', side: 'light' }, rng0),
    ).toBeNull()
    const fresh = reversi.init(2, rng0, {})
    expect(
      reversi.apply(fresh, 0, { type: 'place', square: squareAt('d3') }, rng0),
    ).toBeNull()
  })

  it('takes turns, and refuses moves out of turn or that flip nothing', () => {
    let state = sided()
    // a1 is empty but flips nothing; d4 is taken.
    for (const name of ['a1', 'd4']) {
      expect(
        reversi.apply(
          state,
          0,
          { type: 'place', square: squareAt(name) },
          rng0,
        ),
        name,
      ).toBeNull()
    }
    state = playAll(state, 'd3')
    expect(reversi.toAct(state)).toEqual([1])
    expect(
      reversi.apply(state, 0, { type: 'place', square: squareAt('c3') }, rng0),
    ).toBeNull()
  })

  it('hands the turn straight back when the other side must pass', () => {
    const state = playAll(sided(), 'd3 c3 b3 b2 f5 a3 a1 c1')
    expect(state.game.passed).toBe('dark')
    // Light moved last and moves again.
    expect(reversi.toAct(state)).toEqual([1])
  })

  it('rejects malformed actions', () => {
    const state = sided()
    for (const action of [
      null,
      'place',
      { type: 'place' },
      { type: 'place', square: -1 },
      { type: 'place', square: 64 },
      { type: 'place', square: 19.5 },
      { type: 'place', square: '19' },
      { type: 'side', side: 'X' },
      { type: 'pass' },
      { type: 'again' },
    ]) {
      expect(
        reversi.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('counts wins, ends the round, and starts the next on request', () => {
    let state = playAll(sided('light'), WIPE_OUT)
    // Player 1 held Dark.
    expect(state.wins).toEqual([0, 1])
    expect(reversi.toAct(state)).toEqual([0, 1])
    expect(
      reversi.apply(state, 1, { type: 'place', square: 0 }, rng0),
    ).toBeNull()

    state = reversi.apply(state, 0, { type: 'again' }, rng0)!
    expect(state.game).toEqual(newGame())
    expect(state.sides).toEqual(['light', 'dark'])
    expect(reversi.toAct(state)).toEqual([1])
  })

  it('has a computer that picks a side, plays, and leaves rematches to people', () => {
    const brain = reversi.computer!
    const fresh = reversi.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'hard', rng0)).toEqual({
      type: 'side',
      side: 'dark',
    })

    const state = playAll(sided(), 'd3')
    for (const level of brain.difficulties) {
      const move = brain.choose(state, 1, level.id, rng0)
      expect(reversi.apply(state, 1, move, rng0), level.id).not.toBeNull()
    }

    const over = playAll(sided(), WIPE_OUT)
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows a watcher the same board as the players', () => {
    const state = playAll(sided(), 'd3')
    expect(reversi.view(state, null)).toEqual(reversi.view(state, 0))
    expect(JSON.parse(JSON.stringify(reversi.view(state, null)))).toEqual(state)
  })
})
