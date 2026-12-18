import { describe, expect, it } from 'vitest'
import { POCKET } from './ai'
import { ALL_PINS, newRoll, standingAfter, stepRoll } from './lane'
import { bowling, SHOTS_KEPT, type OnlineState } from './net'

/** No release wobble: `release` adds (rng * 2 - 1) * WOBBLE. */
const still = () => 0.5

/** Straight down the gutter, off the right edge: never a pin. */
const GUTTER = { type: 'roll', board: 15, angle: 6 }

function roll(
  state: OnlineState,
  player: number,
  action: unknown = GUTTER,
): OnlineState {
  const next = bowling.apply(state, player, action, still)
  if (!next)
    throw new Error(`player ${player} can't roll ${JSON.stringify(action)}`)
  return next
}

/** Every remaining ball of the game in the gutter, whoever is up. */
function finish(state: OnlineState): OnlineState {
  while (!state.game.over) state = roll(state, state.game.current)
  return state
}

describe('online bowling', () => {
  it('seats one to four bowlers, and the first sat rolls first', () => {
    expect(bowling.seats).toEqual({ min: 1, max: 4 })
    const state = bowling.init(3, still, {})
    expect(state.game.bowlers).toHaveLength(3)
    expect(bowling.toAct(state)).toEqual([0])
    expect(state.shots).toEqual([])
  })

  it('accepts a valid roll and records the shot for replay', () => {
    const state = bowling.init(2, still, {})
    const next = roll(state, 0, {
      type: 'roll',
      board: POCKET.board,
      angle: POCKET.angle,
    })
    expect(next.seq).toBe(1)
    expect(next.shots).toEqual([
      {
        seq: 1,
        player: 0,
        standing: [...ALL_PINS],
        board: POCKET.board,
        angle: POCKET.angle,
      },
    ])
    // Replaying the record with the lane's own physics gives the host's leave.
    let sim = newRoll(ALL_PINS, POCKET.board, POCKET.angle)
    while (!sim.done) sim = stepRoll(sim)
    const knocked = 10 - standingAfter(sim).length
    expect(next.game.bowlers[0].rolls).toEqual([knocked])
    expect(next.last?.count).toBe(knocked)
  })

  it('adds the release wobble from the host’s random stream', () => {
    const state = bowling.init(1, still, {})
    const next = bowling.apply(
      state,
      0,
      { type: 'roll', board: 0, angle: 0 },
      () => 1,
    )!
    expect(next.shots[0].angle).toBeCloseTo(0.75)
  })

  it('rejects malformed and out-of-range rolls', () => {
    const state = bowling.init(1, still, {})
    for (const action of [
      null,
      undefined,
      'roll',
      42,
      [],
      {},
      { type: 'bowl', board: 0, angle: 0 },
      { type: 'roll' },
      { type: 'roll', board: 0 },
      { type: 'roll', angle: 0 },
      { type: 'roll', board: 0.5, angle: 0 },
      { type: 'roll', board: 16, angle: 0 },
      { type: 'roll', board: -16, angle: 0 },
      { type: 'roll', board: '0', angle: 0 },
      { type: 'roll', board: 0, angle: 6.01 },
      { type: 'roll', board: 0, angle: -7 },
      { type: 'roll', board: 0, angle: Number.NaN },
      { type: 'roll', board: 0, angle: Infinity },
      { type: 'roll', board: Number.NaN, angle: 0 },
      { type: 'roll', board: 0, angle: '1' },
    ]) {
      expect(
        bowling.apply(state, 0, action, still),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('accepts the extremes of the lane', () => {
    const state = bowling.init(1, still, {})
    for (const [board, angle] of [
      [-15, -6],
      [15, 6],
      [0, 0.25],
    ]) {
      expect(
        bowling.apply(state, 0, { type: 'roll', board, angle }, still),
      ).not.toBeNull()
    }
  })

  it('takes turns frame by frame and refuses a roll out of turn', () => {
    let state = bowling.init(2, still, {})
    expect(bowling.apply(state, 1, GUTTER, still)).toBeNull()
    // A gutter ball leaves the frame open: the same bowler rolls again.
    state = roll(state, 0)
    expect(bowling.toAct(state)).toEqual([0])
    expect(bowling.apply(state, 1, GUTTER, still)).toBeNull()
    state = roll(state, 0)
    expect(bowling.toAct(state)).toEqual([1])
    expect(bowling.apply(state, 0, GUTTER, still)).toBeNull()
    state = roll(state, 1)
    state = roll(state, 1)
    expect(state.game.frame).toBe(1)
    expect(bowling.toAct(state)).toEqual([0])
  })

  it('scores with the game’s own rules', () => {
    let state = bowling.init(1, still, {})
    state = roll(state, 0, {
      type: 'roll',
      board: POCKET.board,
      angle: POCKET.angle,
    })
    const first = state.game.bowlers[0].rolls[0]
    expect(first).toBeGreaterThan(0)
    expect(state.last).toMatchObject({ bowler: 0, count: first })
    if (first < 10) {
      expect(state.game.standing).toHaveLength(10 - first)
    }
  })

  it('reports a gutter ball', () => {
    const state = roll(bowling.init(1, still, {}), 0)
    expect(state.last).toMatchObject({ count: 0, gutter: true })
  })

  it('keeps only the most recent shots', () => {
    let state = bowling.init(1, still, {})
    for (let i = 0; i < SHOTS_KEPT + 3; i++) state = roll(state, 0)
    expect(state.shots).toHaveLength(SHOTS_KEPT)
    expect(state.shots.at(-1)!.seq).toBe(SHOTS_KEPT + 3)
    expect(state.shots[0].seq).toBe(4)
  })

  it('ends after ten frames, then anyone may start again', () => {
    let state = finish(bowling.init(2, still, {}))
    expect(state.game.over).toBe(true)
    expect(state.game.bowlers.map((b) => b.rolls.length)).toEqual([20, 20])
    expect(bowling.toAct(state)).toEqual([0, 1])
    expect(bowling.apply(state, 0, GUTTER, still)).toBeNull()

    const seq = state.seq
    state = bowling.apply(state, 1, { type: 'again' }, still)!
    expect(state.game.over).toBe(false)
    expect(state.game.bowlers).toHaveLength(2)
    expect(state.game.bowlers[0].rolls).toEqual([])
    expect(state.shots).toEqual([])
    // The sequence carries on, so no screen mistakes old shots for new.
    expect(state.seq).toBe(seq)
    expect(bowling.toAct(state)).toEqual([0])
  })

  it('refuses Play Again mid-game', () => {
    expect(
      bowling.apply(bowling.init(1, still, {}), 0, { type: 'again' }, still),
    ).toBeNull()
  })

  it('gives the computer a roll the host accepts, at every level', () => {
    let seed = 1
    const rng = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (const level of bowling.computer!.difficulties) {
      let state = bowling.init(1, rng, {})
      // Through a few balls, spares included.
      for (let i = 0; i < 4; i++) {
        const action = bowling.computer!.choose(state, 0, level.id, rng)
        const next = bowling.apply(state, 0, action, rng)
        expect(next, `${level.id} ball ${i}`).not.toBeNull()
        state = next!
      }
    }
  })

  it('leaves the computer quiet once the game is over', () => {
    const state = finish(bowling.init(1, still, {}))
    expect(bowling.computer!.choose(state, 0, 'medium', still)).toBeNull()
  })

  it('shows watchers the same lane as the bowlers', () => {
    const state = roll(bowling.init(2, still, {}), 0)
    const watcher = bowling.view(state, null)
    expect(watcher).toEqual(bowling.view(state, 0))
    expect(JSON.parse(JSON.stringify(watcher))).toEqual(watcher)
  })
})
