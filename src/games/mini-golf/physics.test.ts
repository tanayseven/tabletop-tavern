import { describe, expect, it } from 'vitest'
import { HOLES } from './course'
import {
  BOUNCE,
  CAPTURE_SPEED,
  gateAt,
  launch,
  rollFrame,
  settle,
  simulate,
  speedOf,
  type Ball,
} from './physics'
import { compass } from './testing'

const LANE = HOLES[0]
const DOGLEG = HOLES[1]
const GATE = HOLES[3]
const RAMP = HOLES[4]

/** Rolls a ball on `hole` from `frame`, recording every frame's ball. */
function trace(hole = LANE, ball: Ball, frame = 0) {
  const balls: Ball[] = [ball]
  let b = ball
  for (let f = 0; f < 5000; f++) {
    const r = rollFrame(hole, b, frame + f)
    b = r.ball
    balls.push(b)
    if (r.outcome) return { balls, outcome: r.outcome, ball: b }
  }
  return { balls, outcome: null, ball: b }
}

function struck(x: number, y: number, degrees: number, percent: number) {
  return launch({ x, y, vx: 0, vy: 0 }, compass(degrees), percent / 100)
}

describe('rolling', () => {
  it('slows steadily and stops on its own', () => {
    const { balls, outcome, ball } = trace(LANE, struck(50, 82, 0, 15))
    expect(outcome).toBe('stopped')
    // Every frame a little slower than the one before.
    for (let i = 1; i < balls.length; i++) {
      expect(speedOf(balls[i])).toBeLessThanOrEqual(speedOf(balls[i - 1]))
    }
    // Straight up the lane, stopping short of half-way.
    expect(ball.x).toBeCloseTo(50)
    expect(ball.y).toBeGreaterThan(55)
    expect(ball.y).toBeLessThan(75)
    expect(speedOf(ball)).toBe(0)
  })

  it('bounces off a wall at the mirrored angle, a little slower', () => {
    const { balls } = trace(LANE, struck(42, 70, 45, 35))
    // Find the frame the x velocity flips: the hit on the right-hand wall.
    const hit = balls.findIndex((b, i) => i > 0 && b.vx < 0)
    const before = balls[hit - 1]
    const after = balls[hit]
    expect(before.vx).toBeGreaterThan(0)
    expect(after.vx).toBeCloseTo(-before.vx * BOUNCE, 0)
    // The wall only turns the across-the-lane part; up-the-lane carries on.
    expect(after.vy).toBeLessThan(0)
    expect(speedOf(after)).toBeLessThan(speedOf(before))
  })

  it('slows far faster in sand than on grass', () => {
    // Along the Dog-leg's top corridor into the sand patch.
    const sand = trace(DOGLEG, struck(40, 28, 90, 30))
    expect(sand.outcome).toBe('stopped')
    expect(sand.ball.x).toBeGreaterThan(50)
    expect(sand.ball.x).toBeLessThan(60)

    // The same putt on open grass runs much further.
    const grass = trace(DOGLEG, struck(40, 15, 90, 30))
    expect(grass.ball.x - 40).toBeGreaterThan(2 * (sand.ball.x - 40))
  })

  it('rolls a weak putt up the ramp back down', () => {
    const { balls, outcome, ball } = trace(RAMP, struck(50, 80, 0, 30))
    expect(outcome).toBe('stopped')
    // It did reach the ramp (y 45..60), and then came back below it.
    expect(Math.min(...balls.map((b) => b.y))).toBeLessThan(60)
    expect(ball.y).toBeGreaterThan(60)
    expect(ball.y).toBeLessThan(80)
  })

  it('carries a firm putt over the ramp to rest beyond it', () => {
    const { outcome, ball } = trace(RAMP, struck(50, 80, 0, 40))
    expect(outcome).toBe('stopped')
    expect(ball.y).toBeLessThan(45)
  })

  it('never lets a ball rest on a ramp', () => {
    // Placed at rest in the middle of the ramp, it rolls off downhill.
    const { outcome, ball } = trace(RAMP, { x: 50, y: 52, vx: 0, vy: 0 })
    expect(outcome).toBe('stopped')
    expect(ball.y).toBeGreaterThan(60)
  })
})

describe('the cup', () => {
  it('catches a slow ball', () => {
    expect(trace(LANE, struck(50, 32, 0, 14)).outcome).toBe('holed')
  })

  it('lets a fast ball roll straight over it', () => {
    const { balls, outcome, ball } = trace(LANE, struck(50, 32, 0, 60))
    // It passed over the cup at least once...
    expect(balls.some((b) => Math.abs(b.y - 20) < 1)).toBe(true)
    expect(speedOf(balls.find((b) => Math.abs(b.y - 20) < 1)!)).toBeGreaterThan(
      CAPTURE_SPEED,
    )
    // ...and came to rest well below it.
    expect(outcome).toBe('stopped')
    expect(ball.y).toBeGreaterThan(40)
  })
})

describe('water', () => {
  it('loses a ball whose centre enters it', () => {
    const r = trace(HOLES[2], struck(25, 80, 0, 30))
    expect(r.outcome).toBe('water')
    expect(r.ball.y).toBeLessThanOrEqual(58)
  })
})

describe('the gate', () => {
  const gate = GATE.gates[0]

  it('slides across the gap and back every four seconds', () => {
    expect(gateAt(gate, 0).x1).toBeCloseTo(30)
    expect(gateAt(gate, 240).x1).toBeCloseTo(58)
    expect(gateAt(gate, 480).x1).toBeCloseTo(30)
    // Half-way, it sits across the middle of the gap.
    const mid = gateAt(gate, 120)
    expect(mid.x1).toBeLessThan(50)
    expect(mid.x2).toBeGreaterThan(50)
  })

  it('blocks a ball that arrives while it is across the gap', () => {
    const { outcome, ball } = trace(GATE, struck(50, 62, 0, 30), 90)
    expect(outcome).toBe('stopped')
    expect(ball.y).toBeGreaterThan(50)
  })

  it('lets the ball through while the gap is open', () => {
    const { outcome } = trace(GATE, struck(50, 62, 0, 30), 0)
    expect(outcome).toBe('holed')
  })
})

describe('settle', () => {
  it('moves a ball resting against a wall out from it', () => {
    const { ball, moved } = settle(LANE, { x: 63.7, y: 60, vx: 0, vy: 0 })
    expect(moved).toBe(true)
    expect(ball.x).toBeCloseTo(62)
    expect(ball.y).toBe(60)
  })

  it('leaves a ball in open grass where it is', () => {
    const at = { x: 50, y: 60, vx: 0, vy: 0 }
    expect(settle(LANE, at)).toEqual({ ball: at, moved: false })
  })

  it("moves a ball out of a gate's path, to the side its centre was on", () => {
    const below = settle(GATE, { x: 50, y: 51, vx: 0, vy: 0 })
    expect(below.moved).toBe(true)
    expect(below.ball.y).toBeGreaterThan(53)

    const above = settle(GATE, { x: 50, y: 49, vx: 0, vy: 0 })
    expect(above.ball.y).toBeLessThan(47)
  })
})

describe('simulate', () => {
  it('plays the same shot the same way every time', () => {
    const a = simulate(GATE, { x: 50, y: 62 }, compass(0), 0.3, 90)
    const b = simulate(GATE, { x: 50, y: 62 }, compass(0), 0.3, 90)
    expect(a).toEqual(b)
  })

  it('times the gates from the frame it is given', () => {
    expect(simulate(GATE, { x: 50, y: 62 }, compass(0), 0.3, 0).outcome).toBe(
      'holed',
    )
    expect(simulate(GATE, { x: 50, y: 62 }, compass(0), 0.3, 90).outcome).toBe(
      'stopped',
    )
  })
})
