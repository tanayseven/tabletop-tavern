import { inRect, rectEdges, type Gate, type Hole, type Segment } from './course'

/**
 * How the ball moves. Everything runs in fixed frames of 1/120 s, whatever
 * the screen's refresh rate, so the same shot struck on the same frame always
 * ends in the same place -- which is what lets the computer players play
 * shots forward to judge them, and the tests replay exactly.
 *
 * Distances are course units (a hole is 100 across); speeds are units per
 * second.
 */

/** One frame of game time, in seconds. */
export const DT = 1 / 120
/** Sub-steps per frame, so a fast ball can't jump through a thin wall. */
export const SUBSTEPS = 4
/** Ball radius: about 2.4 units across. */
export const BALL_R = 1.2
/** Cup radius: about 4 units across. */
export const CUP_R = 2
/** A ball over the cup drops in only below this speed. */
export const CAPTURE_SPEED = 42
/** Share of the speed into a wall that comes back out of it. */
export const BOUNCE = 0.7
/** Deceleration on grass. */
export const FRICTION = 30
/** Deceleration in sand: between four and five times grass. */
export const SAND_FRICTION = 140
/** Below this speed, off a ramp, the ball is at rest. */
export const STOP_SPEED = 1.5
/** Launch speeds for the softest and the firmest stroke. */
export const MIN_SPEED = 10
export const MAX_SPEED = 150
/**
 * A ball resting this close to a wall (beyond touching it) counts as against
 * it, and is moved out to `NUDGE_TO` radii from it.
 */
export const NEAR_WALL = 0.6
export const NUDGE_TO = 2.5

export interface Ball {
  x: number
  y: number
  vx: number
  vy: number
}

/** What a frame ended with. `null` means the ball is still rolling. */
export type Outcome = 'holed' | 'water' | 'stopped' | null

export interface GatePosition {
  x1: number
  x2: number
  y1: number
  y2: number
  /** The gate's own speed along x, so it can push the ball. */
  vx: number
}

/**
 * Where a gate is on `frame`. It eases from `from` to `to` and back, so it
 * pauses briefly at each end, and it keeps moving whatever the ball is doing.
 */
export function gateAt(gate: Gate, frame: number): GatePosition {
  const w = (2 * Math.PI) / gate.period
  const t = frame * DT
  const span = gate.to - gate.from
  const left = gate.from + span * (0.5 - 0.5 * Math.cos(w * t))
  return {
    x1: left,
    x2: left + gate.w,
    y1: gate.y - gate.h / 2,
    y2: gate.y + gate.h / 2,
    vx: span * 0.5 * Math.sin(w * t) * w,
  }
}

/** The point of `s` nearest to (x, y). */
export function closestPoint(
  x: number,
  y: number,
  s: Segment,
): { x: number; y: number } {
  const dx = s.x2 - s.x1
  const dy = s.y2 - s.y1
  const len2 = dx * dx + dy * dy
  let k = len2 ? ((x - s.x1) * dx + (y - s.y1) * dy) / len2 : 0
  k = Math.max(0, Math.min(1, k))
  return { x: s.x1 + k * dx, y: s.y1 + k * dy }
}

/**
 * Pushes the ball out of `s` if it overlaps it, and mirrors its velocity
 * (relative to the wall's own motion `wallVx`) with a loss of speed. Mutates
 * `b`: it is only ever handed the private copy `rollFrame` works on.
 */
function collide(b: Ball, s: Segment, wallVx: number): void {
  const c = closestPoint(b.x, b.y, s)
  let nx = b.x - c.x
  let ny = b.y - c.y
  const d = Math.hypot(nx, ny)
  if (d >= BALL_R) return
  if (d < 1e-9) {
    // Dead centre on the line: push out along its normal.
    nx = -(s.y2 - s.y1)
    ny = s.x2 - s.x1
  }
  const n = Math.hypot(nx, ny)
  nx /= n
  ny /= n
  b.x = c.x + nx * BALL_R
  b.y = c.y + ny * BALL_R
  const rx = b.vx - wallVx
  const ry = b.vy
  const dot = rx * nx + ry * ny
  if (dot < 0) {
    b.vx = rx - (1 + BOUNCE) * dot * nx + wallVx
    b.vy = ry - (1 + BOUNCE) * dot * ny
  }
}

export function speedOf(b: Ball): number {
  return Math.hypot(b.vx, b.vy)
}

function rampAt(hole: Hole, x: number, y: number) {
  return hole.ramps.find((r) => inRect(x, y, r.area))
}

export function inSand(hole: Hole, x: number, y: number): boolean {
  return hole.sand.some((r) => inRect(x, y, r))
}

export function inWater(hole: Hole, x: number, y: number): boolean {
  return hole.water.some((r) => inRect(x, y, r))
}

/** The launch velocity for a stroke at `angle` (radians) and `power` 0..1. */
export function launch(ball: Ball, angle: number, power: number): Ball {
  const p = Math.max(0, Math.min(1, power))
  const v = MIN_SPEED + p * (MAX_SPEED - MIN_SPEED)
  return {
    x: ball.x,
    y: ball.y,
    vx: Math.cos(angle) * v,
    vy: Math.sin(angle) * v,
  }
}

/**
 * One fixed frame of rolling on `frame`. Returns the ball after it and what,
 * if anything, ended the roll: holed, in the water, or at rest.
 */
export function rollFrame(
  hole: Hole,
  ball: Ball,
  frame: number,
): { ball: Ball; outcome: Outcome } {
  const b = { ...ball }
  const h = DT / SUBSTEPS
  const gates = hole.gates.map((g) => gateAt(g, frame))
  for (let i = 0; i < SUBSTEPS; i++) {
    const ramp = rampAt(hole, b.x, b.y)
    if (ramp) {
      b.vx += ramp.ax * h
      b.vy += ramp.ay * h
    }
    const friction = inSand(hole, b.x, b.y) ? SAND_FRICTION : FRICTION
    const sp = speedOf(b)
    const dec = friction * h
    if (sp <= dec) {
      b.vx = 0
      b.vy = 0
    } else {
      b.vx *= (sp - dec) / sp
      b.vy *= (sp - dec) / sp
    }
    b.x += b.vx * h
    b.y += b.vy * h
    // Gates first and fixed walls last, so a gate can never push the ball
    // through a wall.
    for (const g of gates) {
      for (const s of rectEdges(g)) collide(b, s, g.vx)
    }
    for (const s of hole.walls) collide(b, s, 0)
    if (inWater(hole, b.x, b.y)) return { ball: b, outcome: 'water' }
    if (
      Math.hypot(b.x - hole.cup.x, b.y - hole.cup.y) < CUP_R &&
      speedOf(b) < CAPTURE_SPEED
    ) {
      return { ball: b, outcome: 'holed' }
    }
  }
  if (!rampAt(hole, b.x, b.y) && speedOf(b) < STOP_SPEED) {
    return { ball: { ...b, vx: 0, vy: 0 }, outcome: 'stopped' }
  }
  return { ball: b, outcome: null }
}

/**
 * The rulings for a ball that has come to rest: one against a wall, or in a
 * gate's path, is moved straight out without penalty so the next stroke can
 * be played. `moved` says whether either applied.
 */
export function settle(hole: Hole, ball: Ball): { ball: Ball; moved: boolean } {
  const b = { ...ball, vx: 0, vy: 0 }
  let moved = false
  for (const g of hole.gates) {
    const off = b.y - g.y
    if (
      b.x > g.from - BALL_R &&
      b.x < g.to + g.w + BALL_R &&
      Math.abs(off) < g.h / 2 + BALL_R + NEAR_WALL
    ) {
      b.y = g.y + (off < 0 ? -1 : 1) * (g.h / 2 + NUDGE_TO * BALL_R)
      moved = true
    }
  }
  for (const s of hole.walls) {
    const c = closestPoint(b.x, b.y, s)
    const d = Math.hypot(b.x - c.x, b.y - c.y)
    if (d < BALL_R + NEAR_WALL && d > 1e-9) {
      b.x = c.x + ((b.x - c.x) / d) * NUDGE_TO * BALL_R
      b.y = c.y + ((b.y - c.y) / d) * NUDGE_TO * BALL_R
      moved = true
    }
  }
  return { ball: b, moved }
}

/** Twenty seconds of game time: the longest any one stroke is played out. */
export const SIM_LIMIT = 2400

export interface ShotResult {
  outcome: 'holed' | 'water' | 'stopped' | 'timeout'
  x: number
  y: number
  frames: number
}

/**
 * Plays a stroke forward through the real rules, from `frame`, without
 * touching any game. The computer players judge shots with this.
 */
export function simulate(
  hole: Hole,
  from: { x: number; y: number },
  angle: number,
  power: number,
  frame: number,
): ShotResult {
  let b = launch({ x: from.x, y: from.y, vx: 0, vy: 0 }, angle, power)
  for (let f = 0; f < SIM_LIMIT; f++) {
    const r = rollFrame(hole, b, frame + f)
    b = r.ball
    if (r.outcome) return { outcome: r.outcome, x: b.x, y: b.y, frames: f + 1 }
  }
  return { outcome: 'timeout', x: b.x, y: b.y, frames: SIM_LIMIT }
}
