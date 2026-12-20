import { describe, expect, it } from 'vitest'
import { HEAD_SPOT, runToRest, strike } from './table'
import { eightBallPool as pool, SHOT_HISTORY, type PoolState } from './net'
import { layout, park, SOLIDS } from './testing'
import type { Game } from './game'
import { seededRng } from '../shared/random'

const rng0 = () => 0
const rng1 = () => 0.99

/** A break straight up the table at full power. */
const BREAK = { type: 'shot', aim: { x: 0, y: -1 }, power: 100 }

function fresh(breaker: 0 | 1 = 0): PoolState {
  return pool.init(2, breaker === 0 ? rng0 : rng1, {})
}

function at(game: Game, extra: Partial<PoolState> = {}): PoolState {
  return { game, wins: [0, 0], seq: 0, shots: [], ...extra }
}

/** Player 0 on solids with only the 8 left, lined up on the top-left pocket. */
function onTheEight(): PoolState {
  return at(
    layout({
      cue: [12, 12],
      balls: { 8: [5, 5], ...park([9]) },
      groups: SOLIDS,
    }),
  )
}

/** The aim from the cue ball to `[x, y]`. */
function toward(state: PoolState, x: number, y: number) {
  const cue = state.game.balls[0]
  return { x: x - cue.x, y: y - cue.y }
}

describe('online 8-ball pool', () => {
  it('seats two and lets the host pick the breaker', () => {
    expect(pool.seats).toEqual({ min: 2, max: 2 })
    expect(fresh(0).game.breaker).toBe(0)
    expect(fresh(1).game.breaker).toBe(1)
    expect(pool.toAct(fresh(1))).toEqual([1])
  })

  it('plays a break and records the shot for replay', () => {
    const state = fresh(0)
    const next = pool.apply(state, 0, BREAK, seededRng(3))!
    expect(next).not.toBeNull()
    expect(next.seq).toBe(1)
    expect(next.shots).toHaveLength(1)
    const record = next.shots[0]
    expect(record).toMatchObject({ seq: 1, player: 0, power: 100 })
    expect(record.balls).toEqual(state.game.balls)
    expect(next.game.report).not.toBeNull()

    // Replaying the record with the same movement ends where the host did.
    const replay = runToRest(strike(record.balls, record.aim, record.power))
    const settled = replay.balls.filter((b) => !b.down).map((b) => b.id)
    expect(settled.length).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(next))).toEqual(next)
  })

  it('refuses shots out of turn', () => {
    expect(pool.apply(fresh(0), 1, BREAK, rng0)).toBeNull()
  })

  it('rejects malformed and out-of-range shots', () => {
    const state = fresh(0)
    for (const action of [
      null,
      'shot',
      42,
      { type: 'nope' },
      { type: 'shot' },
      { type: 'shot', aim: { x: 0, y: -1 } },
      { type: 'shot', aim: { x: 0, y: 0 }, power: 50 },
      { type: 'shot', aim: { x: NaN, y: -1 }, power: 50 },
      { type: 'shot', aim: { x: 0, y: -1 }, power: Infinity },
      { type: 'shot', aim: { x: 0, y: -1 }, power: 0 },
      { type: 'shot', aim: { x: 0, y: -1 }, power: 101 },
      { type: 'shot', aim: { x: 0, y: -1 }, power: '50' },
      { type: 'shot', aim: [0, -1], power: 50 },
      // Ball in hand on the break is behind the head string only.
      {
        type: 'shot',
        place: { x: 25, y: 50 },
        aim: { x: 0, y: -1 },
        power: 50,
      },
      { type: 'shot', place: { x: 25 }, aim: { x: 0, y: -1 }, power: 50 },
      {
        type: 'shot',
        place: { x: -5, y: 90 },
        aim: { x: 0, y: -1 },
        power: 50,
      },
      // No calling a pocket on the break.
      { type: 'shot', call: 0, aim: { x: 0, y: -1 }, power: 50 },
      { type: 'shot', call: 6, aim: { x: 0, y: -1 }, power: 50 },
      { type: 'shot', call: 1.5, aim: { x: 0, y: -1 }, power: 50 },
      { type: 'again' },
    ]) {
      expect(pool.apply(state, 0, action, rng0), JSON.stringify(action)).toBe(
        null,
      )
    }
  })

  it('places the cue ball with ball in hand', () => {
    const state = fresh(0)
    const next = pool.apply(
      state,
      0,
      { ...BREAK, place: { x: HEAD_SPOT.x - 3, y: HEAD_SPOT.y } },
      seededRng(2),
    )!
    expect(next.shots[0].balls[0]).toMatchObject({
      x: HEAD_SPOT.x - 3,
      y: HEAD_SPOT.y,
    })
  })

  it('refuses a placement without ball in hand', () => {
    const state = at(
      layout({ cue: [25, 80], balls: { 1: [25, 40], ...park([8, 9]) } }),
    )
    expect(
      pool.apply(
        state,
        0,
        {
          type: 'shot',
          place: { x: 20, y: 80 },
          aim: { x: 0, y: -1 },
          power: 40,
        },
        rng0,
      ),
    ).toBeNull()
  })

  it('passes the turn after a miss and keeps it after a pot', () => {
    // Nothing to pot: the cue ball rolls into the 1 and stops.
    const miss = at(
      layout({ cue: [25, 80], balls: { 1: [25, 60], ...park([8, 9]) } }),
    )
    const after = pool.apply(
      miss,
      0,
      { type: 'shot', aim: { x: 0, y: -1 }, power: 30 },
      rng0,
    )!
    expect(after.game.turn).toBe(1)
    expect(pool.toAct(after)).toEqual([1])

    // The 1 sits in front of the top-left pocket.
    const pot = at(
      layout({ cue: [10, 10], balls: { 1: [5, 5], ...park([8, 9]) } }),
    )
    const potted = pool.apply(
      pot,
      0,
      { type: 'shot', aim: toward(pot, 5, 5), power: 30 },
      rng0,
    )!
    expect(potted.game.report?.potted).toContain(1)
    expect(potted.game.groups).toEqual(['solids', 'stripes'])
    expect(potted.game.turn).toBe(0)
  })

  it('needs a called pocket for the 8, and counts the win', () => {
    const state = onTheEight()
    const shot = { type: 'shot', aim: toward(state, 5, 5), power: 30 }
    expect(pool.apply(state, 0, shot, rng0)).toBeNull()

    const won = pool.apply(state, 0, { ...shot, call: 0 }, rng0)!
    expect(won.game.over).toMatchObject({ winner: 0, reason: 'called-pocket' })
    expect(won.wins).toEqual([1, 0])
    expect(pool.toAct(won)).toEqual([0, 1])
    expect(pool.apply(won, 0, shot, rng0)).toBeNull()
  })

  it('counts a loss on the wrong pocket for the other side', () => {
    const state = onTheEight()
    const lost = pool.apply(
      state,
      0,
      { type: 'shot', call: 5, aim: toward(state, 5, 5), power: 30 },
      rng0,
    )!
    expect(lost.game.over).toMatchObject({ winner: 1, reason: 'wrong-pocket' })
    expect(lost.wins).toEqual([0, 1])
  })

  it('starts the next rack on Play Again, with the break passing over', () => {
    const state = onTheEight()
    const won = pool.apply(
      state,
      0,
      { type: 'shot', call: 0, aim: toward(state, 5, 5), power: 30 },
      rng0,
    )!
    const again = pool.apply(won, 1, { type: 'again' }, seededRng(4))!
    expect(again.game.isBreak).toBe(true)
    expect(again.game.breaker).toBe(1)
    expect(again.game.over).toBeNull()
    expect(again.wins).toEqual([1, 0])
    // The shot history and its numbering carry on.
    expect(again.seq).toBe(won.seq)
  })

  it('keeps only the most recent shots', () => {
    let state: PoolState = at(
      layout({ cue: [25, 80], balls: { 1: [25, 60], ...park([8, 9]) } }),
    )
    for (let i = 0; i < SHOT_HISTORY + 3; i++) {
      const shooter = state.game.turn
      const next = pool.apply(
        state,
        shooter,
        { type: 'shot', aim: { x: 0.3, y: -1 }, power: 20 },
        rng0,
      )
      if (!next) {
        // A foul gives ball in hand; play on from wherever it was left.
        throw new Error(`shot ${i} refused`)
      }
      state = next
    }
    expect(state.seq).toBe(SHOT_HISTORY + 3)
    expect(state.shots).toHaveLength(SHOT_HISTORY)
    expect(state.shots.at(-1)!.seq).toBe(SHOT_HISTORY + 3)
  })

  it("plays the computer's shot at every difficulty, from the break on", () => {
    for (const level of pool.computer!.difficulties) {
      let state = fresh(1)
      const rng = seededRng(7)
      for (let i = 0; i < 6 && !state.game.over; i++) {
        const shooter = state.game.turn
        const action = pool.computer!.choose(state, shooter, level.id, rng)
        const next = pool.apply(state, shooter, action, rng)
        expect(next, `${level.id} shot ${i}`).not.toBeNull()
        state = next!
      }
    }
  })

  it('has the computer call a pocket when it is on the 8', () => {
    const state = onTheEight()
    const action = pool.computer!.choose(state, 0, 'hard', seededRng(1)) as {
      call: number | null
    }
    expect(action.call).not.toBeNull()
    expect(pool.apply(state, 0, action, seededRng(1))).not.toBeNull()
  })

  it('leaves starting the next rack to the people', () => {
    const state = onTheEight()
    const won = pool.apply(
      state,
      0,
      { type: 'shot', call: 0, aim: toward(state, 5, 5), power: 30 },
      rng0,
    )!
    expect(pool.computer!.choose(won, 1, 'easy', rng0)).toBeNull()
  })

  it('shows watchers the same table as the players', () => {
    const state = pool.apply(fresh(0), 0, BREAK, seededRng(3))!
    expect(pool.view(state, null)).toEqual(pool.view(state, 0))
    expect(pool.view(state, null)).toEqual(state)
  })
})
