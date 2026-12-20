import { describe, expect, it } from 'vitest'
import { hitAt, targetPoint } from './board'
import { newMatch, type Match } from './game'
import {
  COMPUTER_WAIT_STEPS,
  FLIGHT_STEPS,
  MAX_STEPS_PER_FRAME,
  nudgeAim,
  release,
  REVIEW_STEPS,
  setAim,
  sightAt,
  startThrowing,
  STEP_MS,
  stepsFor,
  SWAY,
  SWAY_LOOP,
  swayAt,
  update,
  type ThrowEnv,
  type Thrower,
  type Throwing,
} from './throwing'
import { seededRng } from '../shared/random'

const HOT_SEAT: [Thrower, Thrower] = ['human', 'human']

/** An rng whose scatter is (almost exactly) zero: Box-Muller with v = 1/4. */
const still = () => 0.25

const NORMAL: ThrowEnv = { rng: still, reduced: false }
const REDUCED: ThrowEnv = { rng: still, reduced: true }

function run(state: Throwing, steps: number, env = NORMAL): Throwing {
  for (let i = 0; i < steps; i++) state = update(state, env)
  return state
}

/** Plays a human dart to the end of its flight. */
function throwAndLand(state: Throwing, env = NORMAL): Throwing {
  return run(release(state, env), FLIGHT_STEPS, env)
}

function onScore(remaining: number, match: Match = newMatch()): Match {
  return {
    ...match,
    leg: {
      ...match.leg,
      remaining: [remaining, match.leg.remaining[1]],
      visitStart: remaining,
    },
  }
}

describe('the sight', () => {
  it('sways around the aim point, never far from it', () => {
    for (let t = 0; t < SWAY_LOOP; t += 37) {
      const { x, y } = swayAt(t)
      expect(Math.hypot(x, y)).toBeLessThanOrEqual(SWAY * 1.3)
    }
  })

  it('follows the same loop every time', () => {
    const once = swayAt(1234)
    const again = swayAt(1234 + SWAY_LOOP)
    expect(again.x).toBeCloseTo(once.x, 9)
    expect(again.y).toBeCloseTo(once.y, 9)
    expect(swayAt(10)).not.toEqual(swayAt(40))
  })

  it('moves only while a human is aiming, and not with reduced motion', () => {
    const state = run(startThrowing(newMatch(), HOT_SEAT), 30)
    const aim = state.aims[0]
    expect(sightAt(state, false)).not.toEqual(aim)
    expect(sightAt(state, true)).toEqual(aim)
  })

  it('releases where the sight is at that instant', () => {
    const state = run(startThrowing(newMatch(), HOT_SEAT), 30)
    const sight = sightAt(state, false)
    const thrown = release(state, NORMAL)
    expect(thrown.phase).toBe('flight')
    expect(thrown.flight!.x).toBeCloseTo(sight.x, 6)
    expect(thrown.flight!.y).toBeCloseTo(sight.y, 6)
  })

  it('adds a small scatter of a few units', () => {
    const rng = seededRng(5)
    const state = startThrowing(newMatch(), HOT_SEAT)
    const sight = sightAt(state, false)
    let worst = 0
    for (let i = 0; i < 200; i++) {
      const thrown = release(state, { rng, reduced: false })
      worst = Math.max(
        worst,
        Math.hypot(thrown.flight!.x - sight.x, thrown.flight!.y - sight.y),
      )
    }
    expect(worst).toBeGreaterThan(1)
    expect(worst).toBeLessThan(20)
  })
})

describe('throwing', () => {
  it('lands a dart after about a third of a second', () => {
    let state = release(startThrowing(newMatch(), HOT_SEAT), NORMAL)
    state = run(state, FLIGHT_STEPS - 1)
    expect(state.phase).toBe('flight')
    state = update(state, NORMAL)
    expect(state.phase).toBe('aim')
    expect(state.match.leg.darts).toHaveLength(1)
    expect(FLIGHT_STEPS / 60).toBeCloseTo(1 / 3, 1)
  })

  it('ignores a second Throw while a dart is in the air', () => {
    const state = release(startThrowing(newMatch(), HOT_SEAT), NORMAL)
    expect(release(state, NORMAL)).toBe(state)
    expect(run(state, FLIGHT_STEPS).match.leg.darts).toHaveLength(1)
  })

  it('lands at once with reduced motion', () => {
    const state = release(startThrowing(newMatch(), HOT_SEAT), REDUCED)
    expect(state.phase).toBe('aim')
    expect(state.match.leg.darts).toHaveLength(1)
  })

  it('takes a reduced-motion throw from a random moment of the sway', () => {
    const start = setAim(startThrowing(newMatch(), HOT_SEAT), { x: 0, y: 0 })
    // rng 0.25 picks a quarter of the way round the loop, where the sway is
    // about 10 units right of the aim: an outer bull, not a bull.
    const thrown = release(start, REDUCED)
    const dart = thrown.match.leg.darts[0]
    expect(Math.hypot(dart.at.x, dart.at.y)).toBeGreaterThan(5)
    expect(dart.hit.label).toBe('Outer bull')
  })

  it('moves the aim with a tap or the arrow keys, but never throws', () => {
    let state = startThrowing(newMatch(), HOT_SEAT)
    state = setAim(state, targetPoint('bull'))
    expect(hitAt(state.aims[0]).label).toBe('Bull')
    state = nudgeAim(state, 0, 120)
    expect(state.aims[0]).toEqual({ x: 0, y: 120 })
    expect(state.phase).toBe('aim')
    expect(state.match.leg.darts).toHaveLength(0)
  })

  it('keeps each seat’s aim between visits', () => {
    let state = setAim(startThrowing(newMatch(), HOT_SEAT), targetPoint('T19'))
    for (let i = 0; i < 3; i++) state = throwAndLand(state)
    state = run(state, REVIEW_STEPS)
    expect(state.match.leg.toThrow).toBe(1)
    expect(state.aims[0]).toEqual(targetPoint('T19'))
    expect(state.aims[1]).toEqual(targetPoint('T20'))
  })

  it('shows a visit for a second, then passes the turn', () => {
    let state = startThrowing(newMatch(), HOT_SEAT)
    for (let i = 0; i < 3; i++) state = release(state, REDUCED)
    expect(state.phase).toBe('review')
    expect(state.match.leg.darts).toHaveLength(3)
    state = run(state, REVIEW_STEPS - 1)
    expect(state.phase).toBe('review')
    state = update(state, NORMAL)
    expect(state.phase).toBe('aim')
    expect(state.match.leg.toThrow).toBe(1)
    expect(state.match.leg.darts).toHaveLength(0)
  })

  it('starts the next leg after a checkout', () => {
    const match = onScore(40, newMatch({ start: 301, legsToWin: 2 }))
    let state = setAim(startThrowing(match, HOT_SEAT), targetPoint('D20'))
    state = release(state, REDUCED)
    expect(state.last?.outcome).toBe('leg')
    state = run(state, REVIEW_STEPS)
    expect(state.match.leg.remaining).toEqual([301, 301])
    expect(state.match.leg.toThrow).toBe(1)
  })

  it('stops at the end of the match', () => {
    let state = setAim(
      startThrowing(onScore(50), HOT_SEAT),
      targetPoint('bull'),
    )
    // Reduced motion with rng 0.25 sways about 10 units: aim right of it.
    state = setAim(state, { x: -10, y: 0 })
    state = release(state, REDUCED)
    expect(state.phase).toBe('over')
    expect(state.match.winner).toBe(0)
    expect(update(state, NORMAL)).toBe(state)
    expect(release(state, NORMAL)).toBe(state)
  })
})

describe('the computer', () => {
  it('waits, then throws at its target, and ignores the player', () => {
    let state = startThrowing(newMatch(), ['medium', 'human'])
    expect(state.phase).toBe('computer')
    expect(state.target).toBe('T20')
    expect(state.aims[0]).toEqual(targetPoint('T20'))

    // Nothing the player does has any effect.
    expect(release(state, NORMAL)).toBe(state)
    expect(setAim(state, { x: 0, y: 0 })).toBe(state)

    state = run(state, COMPUTER_WAIT_STEPS - 1, REDUCED)
    expect(state.match.leg.darts).toHaveLength(0)
    state = update(state, REDUCED)
    expect(state.match.leg.darts).toHaveLength(1)
  })

  it('aims at double 20 on 40', () => {
    const state = startThrowing(onScore(40), ['hard', 'human'])
    expect(state.target).toBe('D20')
  })
})

describe('the fixed-step clock', () => {
  it('turns a second of time into sixty steps on any refresh rate', () => {
    for (const hz of [30, 60, 120, 144]) {
      let clock = { carry: 0 }
      let steps = 0
      for (let frame = 0; frame < hz; frame++) {
        const result = stepsFor(clock, 1000 / hz)
        clock = result.clock
        steps += result.steps
      }
      expect(Math.abs(steps - 60)).toBeLessThanOrEqual(1)
    }
  })

  it('pauses: no steps at all, so the sight, the dart and the computer stop', () => {
    const result = stepsFor({ carry: 0 }, 1000, { paused: true })
    expect(result.steps).toBe(0)
  })

  it('steps one frame at a time while paused', () => {
    const state = startThrowing(newMatch(), HOT_SEAT)
    const once = update(state, NORMAL)
    expect(once.clock).toBe(state.clock + 1)
    expect(sightAt(once, false)).not.toEqual(sightAt(state, false))
    expect(once.match).toBe(state.match)
  })

  it('runs at a quarter speed in slow motion', () => {
    let clock = { carry: 0 }
    let steps = 0
    for (let frame = 0; frame < 60; frame++) {
      const result = stepsFor(clock, STEP_MS, { speed: 0.25 })
      clock = result.clock
      steps += result.steps
    }
    expect(steps).toBe(15)
  })

  it('drops time a sleeping tab would otherwise replay', () => {
    expect(stepsFor({ carry: 0 }, 60_000).steps).toBe(MAX_STEPS_PER_FRAME)
  })
})
