import { describe, expect, it } from 'vitest'
import { gameAt, positionOf, type Roll } from './game'
import { backgammon, moverOf, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

/** An rng whose next calls throw these die faces, then 0 forever. */
function dice(...faces: number[]) {
  const queue = faces.map((f) => (f - 1) / 6 + 0.01)
  return () => queue.shift() ?? 0
}

/** Player `tossWinner` won the toss and took `side`. */
function sided(tossWinner = 0, side: 'light' | 'dark' = 'light') {
  const state = backgammon.init(2, tossWinner === 0 ? rng0 : rng1, {})
  return backgammon.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

/** Player 0 is Light; the opening roll is light-dark. */
function opened(light: number, dark: number): OnlineState {
  return backgammon.apply(sided(), 0, { type: 'roll' }, dice(light, dark))!
}

describe('online Backgammon', () => {
  it('lets only the toss winner choose a side, and only once', () => {
    const state = backgammon.init(2, rng1, {})
    expect(backgammon.toAct(state)).toEqual([1])
    expect(
      backgammon.apply(state, 0, { type: 'side', side: 'dark' }, rng0),
    ).toBeNull()
    expect(backgammon.apply(state, 1, { type: 'roll' }, rng0)).toBeNull()

    const next = backgammon.apply(
      state,
      1,
      { type: 'side', side: 'dark' },
      rng0,
    )!
    expect(next.sides).toEqual(['light', 'dark'])
    expect(
      backgammon.apply(next, 1, { type: 'side', side: 'light' }, rng0),
    ).toBeNull()
  })

  it('lets either player throw the opening roll, with the host rolling', () => {
    const state = sided()
    expect(backgammon.toAct(state)).toEqual([0, 1])

    // A tie throws again.
    const tie = backgammon.apply(state, 1, { type: 'roll' }, dice(4, 4))!
    expect(tie.game.phase).toBe('opening')
    expect(tie.game.last).toEqual({ kind: 'opening-tie', die: 4 })

    // Dark (player 1) throws the higher die and plays 5-3 first.
    const next = backgammon.apply(tie, 0, { type: 'roll' }, dice(3, 5))!
    expect(next.game.phase).toBe('move')
    expect(next.game.turn).toBe('dark')
    expect(next.game.roll).toEqual([5, 3])
    expect(moverOf(next)).toBe(1)
    expect(backgammon.toAct(next)).toEqual([1])
  })

  it('takes turns, one step at a time, refusing moves out of turn', () => {
    let state = opened(6, 1)
    expect(backgammon.toAct(state)).toEqual([0])
    expect(
      backgammon.apply(state, 1, { type: 'move', from: 8, to: 2 }, rng0),
    ).toBeNull()
    // 13/7 needs a 6 and is legal; 13/10 needs a 3, which wasn't rolled.
    expect(
      backgammon.apply(state, 0, { type: 'move', from: 13, to: 10 }, rng0),
    ).toBeNull()

    state = backgammon.apply(state, 0, { type: 'move', from: 13, to: 7 }, rng0)!
    expect(state.game.dice).toEqual([1])
    expect(backgammon.toAct(state)).toEqual([0])

    state = backgammon.apply(state, 0, { type: 'move', from: 8, to: 7 }, rng0)!
    expect(state.game.phase).toBe('roll')
    expect(state.game.turn).toBe('dark')
    expect(backgammon.toAct(state)).toEqual([1])
    expect(backgammon.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()

    state = backgammon.apply(state, 1, { type: 'roll' }, dice(5, 2))!
    expect(state.game.roll).toEqual([5, 2])
    expect(state.game.phase).toBe('move')
  })

  it('takes back a step of the turn in progress, but not a finished turn', () => {
    const state = opened(6, 1)
    expect(backgammon.apply(state, 0, { type: 'undo' }, rng0)).toBeNull()

    const moved = backgammon.apply(
      state,
      0,
      { type: 'move', from: 13, to: 7 },
      rng0,
    )!
    expect(backgammon.apply(moved, 1, { type: 'undo' }, rng0)).toBeNull()
    const back = backgammon.apply(moved, 0, { type: 'undo' }, rng0)!
    expect(back.game.position).toEqual(state.game.position)
    expect(back.game.dice).toEqual(state.game.dice)
  })

  it('spends the die it is told to, when one is named', () => {
    const state = opened(6, 1)
    expect(
      backgammon.apply(
        state,
        0,
        { type: 'move', from: 8, to: 7, die: 6 },
        rng0,
      ),
    ).toBeNull()
    const next = backgammon.apply(
      state,
      0,
      { type: 'move', from: 8, to: 7, die: 1 },
      rng0,
    )!
    expect(next.game.dice).toEqual([6])
  })

  it('rejects malformed actions', () => {
    const state = opened(6, 1)
    for (const action of [
      null,
      'roll',
      42,
      { type: 'jump' },
      { type: 'move' },
      { type: 'move', from: 13 },
      { type: 'move', from: -1, to: 7 },
      { type: 'move', from: 26, to: 7 },
      { type: 'move', from: 13, to: 7.5 },
      { type: 'move', from: 13, to: 7, die: 0 },
      { type: 'move', from: 13, to: 7, die: 7 },
      { type: 'move', from: 13, to: 7, die: '6' },
      { type: 'side', side: 'red' },
      { type: 'roll' },
      { type: 'again' },
    ]) {
      expect(
        backgammon.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
    expect(
      backgammon.apply(state, 2, { type: 'move', from: 13, to: 7 }, rng0),
    ).toBeNull()
  })

  it('scores a finished game by side, and either player starts the next', () => {
    // Light bears off its last checker with the 1, against a Dark side that
    // has borne nothing off: a gammon, two points.
    const position = positionOf({ 1: 1 }, { 6: 15 })
    const roll: Roll = [2, 1]
    let state: OnlineState = {
      ...sided(),
      game: gameAt(position, 'light', roll),
    }
    state = backgammon.apply(state, 0, { type: 'move', from: 1, to: 0 }, rng0)!
    expect(state.game.result).toEqual({ winner: 'light', points: 2 })
    expect(state.points).toEqual({ light: 2, dark: 0 })
    expect(backgammon.toAct(state)).toEqual([0, 1])
    expect(backgammon.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()

    state = backgammon.apply(state, 1, { type: 'again' }, rng0)!
    expect(state.game.phase).toBe('opening')
    expect(state.points).toEqual({ light: 2, dark: 0 })
    expect(state.sides).toEqual(['light', 'dark'])
  })

  it('has a computer that picks a side, rolls, plays a whole turn and leaves rematches to people', () => {
    const brain = backgammon.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'very-easy',
      'easy',
      'medium',
      'hard',
    ])
    const fresh = backgammon.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'hard', rng0)).toEqual({
      type: 'side',
      side: 'light',
    })
    expect(brain.choose(sided(), 1, 'hard', rng0)).toEqual({ type: 'roll' })

    // Dark (player 1, the computer) starts with 6-5 and plays it out.
    const state = opened(5, 6)
    for (const difficulty of ['very-easy', 'medium'] as const) {
      let turn = state
      while (turn.game.phase === 'move' && turn.game.turn === 'dark') {
        const action = brain.choose(turn, 1, difficulty, rng0)
        const next = backgammon.apply(turn, 1, action, rng0)
        expect(next, JSON.stringify(action)).not.toBeNull()
        turn = next!
      }
      expect(turn.game.turn).toBe('light')
    }

    const position = positionOf({ 1: 1 }, { 6: 15 })
    let over: OnlineState = {
      ...sided(),
      game: gameAt(position, 'light', [2, 1]),
    }
    over = backgammon.apply(over, 0, { type: 'move', from: 1, to: 0 }, rng0)!
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows players and watchers the same, JSON-safe board', () => {
    const state = opened(6, 1)
    const watcher = backgammon.view(state, null)
    expect(backgammon.view(state, 0)).toEqual(watcher)
    expect(backgammon.view(state, 1)).toEqual(watcher)
    expect(JSON.parse(JSON.stringify(watcher))).toEqual(watcher)
  })
})
