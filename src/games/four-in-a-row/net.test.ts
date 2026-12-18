import { describe, expect, it } from 'vitest'
import { emptyGame, type Side } from './game'
import { fourInARow, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

function sided(tossWinner = 0, side: Side = 'solid'): OnlineState {
  const state = fourInARow.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return fourInARow.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

function play(state: OnlineState, ...moves: [number, number][]): OnlineState {
  for (const [player, column] of moves) {
    const next = fourInARow.apply(state, player, { type: 'drop', column }, rng0)
    if (!next) throw new Error(`player ${player} can't drop in ${column}`)
    state = next
  }
  return state
}

/** Player 0 (Solid) stacks column 0 while player 1 answers in column 1. */
const SOLID_WINS: [number, number][] = [
  [0, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 0],
]

describe('online Four in a Row', () => {
  it('lets only the toss winner pick a side, and that side drops first', () => {
    const state = fourInARow.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(fourInARow.toAct(state)).toEqual([1])
    expect(
      fourInARow.apply(state, 0, { type: 'side', side: 'solid' }, rng0),
    ).toBeNull()

    const next = fourInARow.apply(
      state,
      1,
      { type: 'side', side: 'ring' },
      rng0,
    )!
    expect(next.sides).toEqual(['solid', 'ring'])
    expect(next.game).toEqual(emptyGame('ring'))
    expect(fourInARow.toAct(next)).toEqual([1])
  })

  it('refuses a second side choice and moves before the choice', () => {
    expect(
      fourInARow.apply(sided(), 0, { type: 'side', side: 'ring' }, rng0),
    ).toBeNull()
    const fresh = fourInARow.init(2, rng0, {})
    expect(
      fourInARow.apply(fresh, 0, { type: 'drop', column: 3 }, rng0),
    ).toBeNull()
  })

  it('takes turns, and refuses moves out of turn or into a full column', () => {
    let state = play(sided(), [0, 3])
    expect(fourInARow.toAct(state)).toEqual([1])
    expect(
      fourInARow.apply(state, 0, { type: 'drop', column: 3 }, rng0),
    ).toBeNull()
    state = play(state, [1, 3], [0, 3], [1, 3], [0, 3], [1, 3])
    expect(state.game.heights[3]).toBe(6)
    expect(
      fourInARow.apply(state, 0, { type: 'drop', column: 3 }, rng0),
    ).toBeNull()
  })

  it('rejects malformed actions', () => {
    const state = sided()
    for (const action of [
      null,
      'drop',
      { type: 'drop' },
      { type: 'drop', column: -1 },
      { type: 'drop', column: 7 },
      { type: 'drop', column: 1.5 },
      { type: 'drop', column: '3' },
      { type: 'side', side: 'X' },
      { type: 'again' },
      { type: 'nope' },
    ]) {
      expect(
        fourInARow.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('counts wins, ends the round, and starts the next on request', () => {
    let state = play(sided(), ...SOLID_WINS)
    expect(state.wins).toEqual([1, 0])
    expect(state.game.winner).toBe('solid')
    expect(fourInARow.toAct(state)).toEqual([0, 1])
    expect(
      fourInARow.apply(state, 1, { type: 'drop', column: 5 }, rng0),
    ).toBeNull()

    state = fourInARow.apply(state, 1, { type: 'again' }, rng0)!
    expect(state.game).toEqual(emptyGame('solid'))
    expect(state.wins).toEqual([1, 0])
    expect(fourInARow.toAct(state)).toEqual([0])
  })

  it('has a computer that picks a side, plays, and leaves rematches to people', () => {
    const brain = fourInARow.computer!
    const fresh = fourInARow.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'hard', rng0)).toEqual({
      type: 'side',
      side: 'solid',
    })

    const state = play(sided(), [0, 3])
    for (const level of brain.difficulties) {
      const move = brain.choose(state, 1, level.id, rng0)
      expect(fourInARow.apply(state, 1, move, rng0), level.id).not.toBeNull()
    }

    const over = play(sided(), ...SOLID_WINS)
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows a watcher the same board as the players', () => {
    const state = play(sided(), [0, 3])
    expect(fourInARow.view(state, null)).toEqual(fourInARow.view(state, 0))
    expect(JSON.parse(JSON.stringify(fourInARow.view(state, null)))).toEqual(
      state,
    )
  })
})
