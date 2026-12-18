import { describe, expect, it } from 'vitest'
import { destinations, gameFrom, newGame, pointAt as pt } from './game'
import { xiangqi, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function seated(tossWinner = 0, side: 'red' | 'black' = 'red'): OnlineState {
  const state = xiangqi.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return xiangqi.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

const move = (from: string, to: string) => ({
  type: 'move',
  from: pt(from),
  to: pt(to),
})

/** Red (player 0) mates with the chariot from a1 to a10. */
function mateInOne(): OnlineState {
  return {
    ...seated(),
    game: gameFrom({ d1: 'G', a1: 'R', e8: 'S', e10: 'g', f10: 'a' }),
  }
}

describe('online xiangqi', () => {
  it('seats two players', () => {
    expect(xiangqi.seats).toEqual({ min: 2, max: 2 })
  })

  it('lets only the toss winner pick a side, and Red moves first', () => {
    const state = xiangqi.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(xiangqi.toAct(state)).toEqual([1])
    expect(
      xiangqi.apply(state, 0, { type: 'side', side: 'red' }, rng0),
    ).toBeNull()

    const next = xiangqi.apply(state, 1, { type: 'side', side: 'black' }, rng0)!
    expect(next.sides).toEqual(['red', 'black'])
    // Player 1 chose Black, so player 0 opens.
    expect(xiangqi.toAct(next)).toEqual([0])
  })

  it('refuses a second side choice, and moves before the sides are set', () => {
    expect(
      xiangqi.apply(seated(), 0, { type: 'side', side: 'black' }, rng0),
    ).toBeNull()
    const fresh = xiangqi.init(2, rng0, {})
    expect(xiangqi.apply(fresh, 0, move('h3', 'e3'), rng0)).toBeNull()
  })

  it('takes turns, and refuses moves out of turn or against the rules', () => {
    let state = xiangqi.apply(seated(), 0, move('h3', 'e3'), rng0)!
    expect(state).not.toBeNull()
    expect(xiangqi.toAct(state)).toEqual([1])
    // Red again, out of turn.
    expect(xiangqi.apply(state, 0, move('b3', 'e3'), rng0)).toBeNull()
    // Black, but a soldier steps one point at a time.
    expect(xiangqi.apply(state, 1, move('e7', 'e5'), rng0)).toBeNull()
    state = xiangqi.apply(state, 1, move('h10', 'g8'), rng0)!
    expect(xiangqi.toAct(state)).toEqual([0])
  })

  it('rejects malformed actions', () => {
    const state = seated()
    for (const action of [
      null,
      'move',
      42,
      { type: 'move' },
      { type: 'move', from: pt('h3') },
      { type: 'move', from: -1, to: pt('e3') },
      { type: 'move', from: pt('h3'), to: 90 },
      { type: 'move', from: pt('h3'), to: 22.5 },
      { type: 'move', from: 'h3', to: 'e3' },
      { type: 'side', side: 'white' },
      { type: 'again' },
      { type: 'resign' },
    ]) {
      expect(
        xiangqi.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('ends on checkmate, then lets either player start again with the same sides', () => {
    const state = xiangqi.apply(mateInOne(), 0, move('a1', 'a10'), rng0)!
    expect(state.game.status).toEqual({
      kind: 'won',
      winner: 'red',
      reason: 'checkmate',
    })
    expect(xiangqi.toAct(state)).toEqual([0, 1])
    expect(xiangqi.apply(state, 1, move('e10', 'e9'), rng0)).toBeNull()

    const again = xiangqi.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.game).toEqual(newGame())
    expect(again.sides).toEqual(['red', 'black'])
    expect(xiangqi.toAct(again)).toEqual([0])
    expect(xiangqi.apply(again, 0, { type: 'again' }, rng0)).toBeNull()
  })

  it('has a computer that picks a side, plays legally, and leaves rematches to people', () => {
    const brain = xiangqi.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'very-easy',
      'easy',
      'medium',
      'hard',
    ])
    const fresh = xiangqi.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'easy', rng0)).toEqual({
      type: 'side',
      side: 'red',
    })

    const state = xiangqi.apply(seated(), 0, move('h3', 'e3'), rng0)!
    for (const level of brain.difficulties) {
      const action = brain.choose(state, 1, level.id, rng0)
      expect(xiangqi.apply(state, 1, action, rng0), level.id).not.toBeNull()
    }

    const over = xiangqi.apply(mateInOne(), 0, move('a1', 'a10'), rng0)!
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows watchers the same board as the players, as plain data the rules can read', () => {
    const state = xiangqi.apply(seated(), 0, move('h3', 'e3'), rng0)!
    expect(xiangqi.view(state, null)).toEqual(xiangqi.view(state, 0))
    const wire = JSON.parse(JSON.stringify(xiangqi.view(state, null)))
    expect(wire).toEqual(state)
    // A board that crossed the network still answers the board's questions.
    expect(destinations(wire.game, pt('h10'))).toEqual(
      destinations(state.game, pt('h10')),
    )
  })
})
