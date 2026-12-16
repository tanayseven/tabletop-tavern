import type { Rng } from '../shared/difficulty'

/**
 * The table and the movement of the balls.
 *
 * Units are inches and seconds. The table is drawn upright: the head cushion,
 * where the break is played from, is at the bottom (large y) and the foot
 * cushion at the top. Movement is worked out in fixed steps -- sixty ticks per
 * second of play, each split into eight -- using only arithmetic and square
 * roots, so the same shot from the same position always ends the same way
 * whatever the screen's frame rate.
 *
 * The rules never see a ball in motion: they get the table as it stood before
 * the shot and the {@link Shot} record of what happened during it.
 */

/** Playing surface, cushion to cushion: twice as long as it is wide. */
export const WIDTH = 50
export const LENGTH = 100
export const BALL_RADIUS = 1.125
export const BALL_DIAMETER = 2 * BALL_RADIUS

/** The head string, a quarter of the length from the head cushion. */
export const HEAD_STRING = LENGTH * 0.75
export const FOOT_SPOT = { x: WIDTH / 2, y: LENGTH * 0.25 } as const
/** Where the cue ball starts, and where a lost cue ball is put back near. */
export const HEAD_SPOT = { x: WIDTH / 2, y: LENGTH * 0.875 } as const

export const TICKS_PER_SECOND = 60
export const TICK = 1 / TICKS_PER_SECOND
export const SUBSTEPS = 8
/** A shot that somehow never settles is stopped after this long. */
export const MAX_TICKS = TICKS_PER_SECOND * 40

/** Share of its speed a ball keeps off a cushion. */
const CUSHION = 0.78
/** Ball-to-ball restitution: almost perfectly elastic. */
const BALL_RESTITUTION = 0.95
/** Rolling slows a ball by A + B * speed inches per second, per second. */
const FRICTION_A = 16
const FRICTION_B = 0.4
/** Below this speed a ball stops. */
const STOP_SPEED = 1.2

/** The slowest and fastest cue-ball speeds the power control maps onto. */
const MIN_SPEED = 20
const SPEED_PER_POWER = 3.6

export interface Pocket {
  readonly x: number
  readonly y: number
  /** A ball drops once its centre is closer than this. */
  readonly r: number
  readonly name: string
}

/** Corners are a little more generous than the side pockets. */
export const POCKETS: readonly Pocket[] = [
  { x: 0, y: 0, r: 2.6, name: 'top left' },
  { x: WIDTH, y: 0, r: 2.6, name: 'top right' },
  { x: 0, y: LENGTH / 2, r: 2.3, name: 'left side' },
  { x: WIDTH, y: LENGTH / 2, r: 2.3, name: 'right side' },
  { x: 0, y: LENGTH, r: 2.6, name: 'bottom left' },
  { x: WIDTH, y: LENGTH, r: 2.6, name: 'bottom right' },
]

/** Ball 0 is the cue ball; 1-15 are the object balls, by number. */
export interface Ball {
  readonly id: number
  readonly x: number
  readonly y: number
  readonly down: boolean
}

export interface Vec {
  readonly x: number
  readonly y: number
}

export function unit(x: number, y: number): Vec {
  const length = Math.sqrt(x * x + y * y) || 1
  return { x: x / length, y: y / length }
}

/** Rotates a direction by `radians`; positive turns clockwise on screen. */
export function rotate(v: Vec, radians: number): Vec {
  const c = Math.cos(radians)
  const s = Math.sin(radians)
  return unit(v.x * c - v.y * s, v.x * s + v.y * c)
}

export const DEGREE = Math.PI / 180

export function distanceSquared(a: Vec, b: Vec): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

/**
 * Rack positions, apex on the foot spot and rows running towards the foot
 * cushion. Slot 4 is the middle of the third row; 10 and 14 are the two back
 * corners. The hundredth-of-an-inch gaps keep the rack from starting in
 * contact, which the collision step would otherwise push apart.
 */
export function rackSlots(): Vec[] {
  const rowStep = Math.sqrt(3) * BALL_RADIUS + 0.01
  const slots: Vec[] = []
  for (let row = 0; row < 5; row++) {
    for (let j = 0; j <= row; j++) {
      slots.push({
        x: FOOT_SPOT.x + (j - row / 2) * (BALL_DIAMETER + 0.01),
        y: FOOT_SPOT.y - row * rowStep,
      })
    }
  }
  return slots
}

export const EIGHT_SLOT = 4
export const BACK_CORNER_SLOTS = [10, 14] as const

/**
 * Fifteen balls in a triangle: the 8 in the middle of the third row, one solid
 * and one stripe in the back corners (either way round), everything else at
 * random. The cue ball starts on the head spot, though the breaker will move
 * it.
 */
export function rackBalls(rng: Rng): Ball[] {
  const take = (from: number[]) =>
    from.splice(Math.floor(rng() * from.length), 1)[0]
  const solids = [1, 2, 3, 4, 5, 6, 7]
  const stripes = [9, 10, 11, 12, 13, 14, 15]
  const corners = [take(solids), take(stripes)]
  if (rng() < 0.5) corners.reverse()
  const rest = [...solids, ...stripes]

  const bySlot: number[] = []
  for (let slot = 0; slot < 15; slot++) {
    if (slot === EIGHT_SLOT) bySlot.push(8)
    else if (slot === BACK_CORNER_SLOTS[0]) bySlot.push(corners[0])
    else if (slot === BACK_CORNER_SLOTS[1]) bySlot.push(corners[1])
    else bySlot.push(take(rest))
  }

  const slots = rackSlots()
  const balls: Ball[] = [{ id: 0, ...HEAD_SPOT, down: false }]
  for (let id = 1; id <= 15; id++) {
    const slot = bySlot.indexOf(id)
    balls.push({ id, ...slots[slot], down: false })
  }
  return balls
}

/** A ball in motion: only ever inside a {@link Shot}. */
export interface MovingBall {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  down: boolean
}

export interface Drop {
  readonly id: number
  readonly pocket: number
  readonly tick: number
}

/**
 * One shot in flight, and the record the rules need once it ends.
 *
 * This is the one mutable thing in the game: {@link step} advances it in
 * place, because copying sixteen balls 480 times a second of play would be
 * pure waste. It is always a private copy made by {@link strike}, so nothing
 * outside the shot can see it change.
 */
export interface Shot {
  balls: MovingBall[]
  /** The first object ball the cue ball touched, or `null`. */
  firstHit: number | null
  /** Whether that ball started the shot behind the head string. */
  firstHitWasBehind: boolean
  /** The cue ball went past the head string before touching anything. */
  cueCrossed: boolean
  /** A ball touched a cushion after the first contact. */
  cushionAfterHit: boolean
  /** Object balls that touched a cushion, in order, each once. */
  cushioned: number[]
  drops: Drop[]
  /** Which balls started behind the head string, by id. */
  readonly startedBehind: readonly boolean[]
  ticks: number
}

/** The cue-ball speed, in inches per second, for a power of 1 to 100. */
export function speedFor(power: number): number {
  return MIN_SPEED + power * SPEED_PER_POWER
}

/** Strikes the cue ball in its centre, starting a shot on a copy of `balls`. */
export function strike(balls: readonly Ball[], aim: Vec, power: number): Shot {
  const direction = unit(aim.x, aim.y)
  const speed = speedFor(power)
  const moving: MovingBall[] = balls.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    vx: 0,
    vy: 0,
    down: b.down,
  }))
  moving[0].vx = direction.x * speed
  moving[0].vy = direction.y * speed
  return {
    balls: moving,
    firstHit: null,
    firstHitWasBehind: false,
    cueCrossed: false,
    cushionAfterHit: false,
    cushioned: [],
    drops: [],
    startedBehind: balls.map((b) => b.y >= HEAD_STRING),
    ticks: 0,
  }
}

function isMoving(b: MovingBall): boolean {
  return !b.down && (b.vx !== 0 || b.vy !== 0)
}

function touchCushion(shot: Shot, id: number) {
  if (shot.firstHit !== null) shot.cushionAfterHit = true
  if (id !== 0 && !shot.cushioned.includes(id)) shot.cushioned.push(id)
}

function moveAndDrop(shot: Shot, b: MovingBall, h: number) {
  b.x += b.vx * h
  b.y += b.vy * h
  for (let p = 0; p < POCKETS.length; p++) {
    const pocket = POCKETS[p]
    if (distanceSquared(b, pocket) < pocket.r * pocket.r) {
      b.down = true
      b.vx = 0
      b.vy = 0
      shot.drops.push({ id: b.id, pocket: p, tick: shot.ticks })
      return
    }
  }
  let hit = false
  if (b.x < BALL_RADIUS) {
    b.x = BALL_RADIUS
    b.vx = Math.abs(b.vx) * CUSHION
    hit = true
  }
  if (b.x > WIDTH - BALL_RADIUS) {
    b.x = WIDTH - BALL_RADIUS
    b.vx = -Math.abs(b.vx) * CUSHION
    hit = true
  }
  if (b.y < BALL_RADIUS) {
    b.y = BALL_RADIUS
    b.vy = Math.abs(b.vy) * CUSHION
    hit = true
  }
  if (b.y > LENGTH - BALL_RADIUS) {
    b.y = LENGTH - BALL_RADIUS
    b.vy = -Math.abs(b.vy) * CUSHION
    hit = true
  }
  if (hit) touchCushion(shot, b.id)
}

function collide(shot: Shot, a: MovingBall, b: MovingBall) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d2 = dx * dx + dy * dy
  if (d2 >= BALL_DIAMETER * BALL_DIAMETER) return
  const d = Math.sqrt(d2) || 1e-6
  const nx = dx / d
  const ny = dy / d
  // Separate them first, so balls never come to rest overlapping.
  const push = (BALL_DIAMETER - d) / 2
  a.x -= nx * push
  a.y -= ny * push
  b.x += nx * push
  b.y += ny * push
  const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (approach > 0) {
    const impulse = (approach * (1 + BALL_RESTITUTION)) / 2
    a.vx -= impulse * nx
    a.vy -= impulse * ny
    b.vx += impulse * nx
    b.vy += impulse * ny
  }
  if (shot.firstHit === null && (a.id === 0 || b.id === 0)) {
    shot.firstHit = a.id === 0 ? b.id : a.id
    shot.firstHitWasBehind = shot.startedBehind[shot.firstHit]
  }
}

function slowDown(b: MovingBall, h: number) {
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
  const loss = (FRICTION_A + FRICTION_B * speed) * h
  if (speed < STOP_SPEED || loss >= speed) {
    b.vx = 0
    b.vy = 0
  } else {
    b.vx *= (speed - loss) / speed
    b.vy *= (speed - loss) / speed
  }
}

/**
 * Advances the shot by one tick (a sixtieth of a second, in eight substeps).
 * Returns whether anything is still moving. Mutates `shot` -- see {@link Shot}.
 */
export function step(shot: Shot): boolean {
  const { balls } = shot
  const h = TICK / SUBSTEPS
  for (let sub = 0; sub < SUBSTEPS; sub++) {
    for (const b of balls) if (isMoving(b)) moveAndDrop(shot, b, h)
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]
      if (a.down) continue
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]
        if (b.down || (!isMoving(a) && !isMoving(b))) continue
        collide(shot, a, b)
      }
    }
    for (const b of balls) if (isMoving(b)) slowDown(b, h)
    const cue = balls[0]
    if (shot.firstHit === null && !cue.down && cue.y < HEAD_STRING) {
      shot.cueCrossed = true
    }
  }
  shot.ticks++
  const moving = balls.some(isMoving)
  if (!moving || shot.ticks >= MAX_TICKS) {
    for (const b of balls) {
      b.vx = 0
      b.vy = 0
    }
    return false
  }
  return true
}

/** Whether the shot has ended: every ball stopped (or the time limit hit). */
export function settled(shot: Shot): boolean {
  return !shot.balls.some(isMoving)
}

/** Runs a shot until every ball has stopped. Returns the same shot. */
export function runToRest(shot: Shot): Shot {
  while (step(shot));
  return shot
}

/** The balls as they stand, frozen -- for the rules, once the shot ends. */
export function restingBalls(shot: Shot): Ball[] {
  return shot.balls.map(({ id, x, y, down }) => ({ id, x, y, down }))
}

/** Whether the straight path from `a` to `b` is clear of every other ball. */
export function pathClear(
  balls: readonly Ball[],
  a: Vec,
  b: Vec,
  skip: readonly number[],
): boolean {
  const vx = b.x - a.x
  const vy = b.y - a.y
  const length2 = vx * vx + vy * vy || 1
  for (const ball of balls) {
    if (ball.down || skip.includes(ball.id)) continue
    let t = ((ball.x - a.x) * vx + (ball.y - a.y) * vy) / length2
    t = Math.max(0, Math.min(1, t))
    const px = a.x + vx * t - ball.x
    const py = a.y + vy * t - ball.y
    if (px * px + py * py < BALL_DIAMETER * BALL_DIAMETER * 0.98) return false
  }
  return true
}

/**
 * Where the cue ball, sent from `from` along `direction`, first meets an
 * object ball or a cushion: the end of the aim line.
 */
export function aimEnd(
  balls: readonly Ball[],
  from: Vec,
  direction: Vec,
): { x: number; y: number; ball: number | null } {
  let best = Infinity
  let ball: number | null = null
  for (const b of balls) {
    if (b.id === 0 || b.down) continue
    const fx = from.x - b.x
    const fy = from.y - b.y
    const bq = fx * direction.x + fy * direction.y
    const cq = fx * fx + fy * fy - BALL_DIAMETER * BALL_DIAMETER
    const disc = bq * bq - cq
    if (disc < 0) continue
    const t = -bq - Math.sqrt(disc)
    if (t > 0 && t < best) {
      best = t
      ball = b.id
    }
  }
  const edges: [number, number, number][] = [
    [direction.x, from.x, WIDTH],
    [direction.y, from.y, LENGTH],
  ]
  for (const [v, start, size] of edges) {
    if (v === 0) continue
    const edge = v > 0 ? size - BALL_RADIUS : BALL_RADIUS
    const t = (edge - start) / v
    if (t >= 0 && t < best) {
      best = t
      ball = null
    }
  }
  if (!Number.isFinite(best)) best = 0
  return {
    x: from.x + direction.x * best,
    y: from.y + direction.y * best,
    ball,
  }
}
