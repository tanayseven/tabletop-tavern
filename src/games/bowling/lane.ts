/**
 * The lane and the pin physics.
 *
 * Seen from above, in lane units (a board is a little over one): x runs across
 * the lane with 0 at the centre and positive to the bowler's right, y runs
 * from the foul line (0) towards the pins. The pins, ball and lane width keep
 * their real proportions; only the distance to the pins is shortened, which is
 * why every angle in this game is small.
 *
 * Everything advances in fixed ticks of 1/120 s, so the same start, angle and
 * wobble always give the same pins down, however fast the screen refreshes.
 */

/** One tick of the simulation, in seconds. */
export const DT = 1 / 120

/** Half the lane's width, gutters excluded. */
export const LANE_HALF = 20.75
export const GUTTER = 6
export const BALL_R = 4.25
export const PIN_R = 2.4
/** A fallen pin lies on its side, so it sweeps a wider circle. */
export const DOWN_R = 3
const BALL_MASS = 15
const PIN_MASS = 3.5

/** Distance from the foul line to the head pin. */
export const HEAD_Y = 96
/** Rows of the triangle are a foot apart along the diagonal. */
export const ROW = 12 * Math.sin(Math.PI / 3)
/** Past the back row: anything beyond this has fallen into the pit. */
export const PIT_Y = HEAD_Y + 3 * ROW + 12

/** The ball's one fixed speed, in lane units per second. */
const BALL_SPEED = 240
/** The width of one board: 39 boards across the lane. */
export const BOARD = (2 * LANE_HALF) / 39
/** How far the ball may be moved either side of centre, in boards. */
export const MAX_BOARD = 15
/** How far the aim may turn either side of straight, in degrees. */
export const MAX_ANGLE = 6

/** The closing speed a pin must be struck at to fall. */
const KNOCK_SPEED = 6
/** How quickly a sliding pin slows, in lane units per second squared. */
const FRICTION = 90
const RESTITUTION = 0.55
/** A roll never runs longer than this, whatever the pins are doing. */
export const MAX_TICKS = 4 * 120
/** Ticks of stillness, once the ball has gone, that end a roll. */
const QUIET_TICKS = 30

export type PinId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export interface PinSpot {
  readonly id: PinId
  readonly x: number
  readonly y: number
  /** 0 for the head pin, 3 for the back row. */
  readonly row: number
}

/** Numbered the standard way: 1 at the head, 7 to 10 left to right at the back. */
export const PIN_SPOTS: readonly PinSpot[] = (
  [
    [0, 0],
    [-6, 1],
    [6, 1],
    [-12, 2],
    [0, 2],
    [12, 2],
    [-18, 3],
    [-6, 3],
    [6, 3],
    [18, 3],
  ] as const
).map(([x, row], i) => ({
  id: (i + 1) as PinId,
  x,
  y: HEAD_Y + row * ROW,
  row,
}))

export const ALL_PINS: readonly PinId[] = PIN_SPOTS.map((p) => p.id)

export function spot(id: PinId): PinSpot {
  return PIN_SPOTS[id - 1]
}

/** `gone` pins have been swept away, or slid off the deck, or were never up. */
export type PinState = 'standing' | 'down' | 'gone'

export interface Pin {
  readonly id: PinId
  readonly x: number
  readonly y: number
  readonly vx: number
  readonly vy: number
  readonly state: PinState
  /** The ball itself touched this pin, as opposed to another pin. */
  readonly byBall: boolean
}

export interface Ball {
  readonly x: number
  readonly y: number
  readonly vx: number
  readonly vy: number
  readonly gutter: boolean
  /** Past the pins and into the pit. */
  readonly gone: boolean
}

/** One delivery in flight. */
export interface Roll {
  readonly tick: number
  readonly quiet: number
  readonly done: boolean
  readonly ball: Ball
  readonly pins: readonly Pin[]
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
type MBall = Mutable<Ball>
type MPin = Mutable<Pin>
interface MRoll {
  tick: number
  quiet: number
  done: boolean
  ball: MBall
  pins: MPin[]
}

export function boardX(board: number): number {
  return board * BOARD
}

/**
 * A ball released from `board` (negative is left of centre) at `angle`
 * degrees (positive drifts right), at a rack where only `standing` are up.
 */
export function newRoll(
  standing: readonly PinId[],
  board: number,
  angle: number,
): Roll {
  const rad = (angle * Math.PI) / 180
  return {
    tick: 0,
    quiet: 0,
    done: false,
    ball: {
      x: boardX(board),
      y: 0,
      vx: BALL_SPEED * Math.sin(rad),
      vy: BALL_SPEED * Math.cos(rad),
      gutter: false,
      gone: false,
    },
    pins: PIN_SPOTS.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      state: standing.includes(p.id) ? 'standing' : 'gone',
      byBall: false,
    })),
  }
}

interface Body {
  x: number
  y: number
  vx: number
  vy: number
}

/**
 * Separates two overlapping circles and, if they are closing, exchanges
 * momentum along the line between their centres. Returns the closing speed,
 * or 0 when they weren't touching or were already parting.
 */
function collide(
  a: Body,
  ma: number,
  ra: number,
  b: Body,
  mb: number,
  rb: number,
): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dist = Math.hypot(dx, dy)
  const min = ra + rb
  if (dist >= min || dist === 0) return 0
  const nx = dx / dist
  const ny = dy / dist
  const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  const push = (min - dist) / 2
  a.x -= nx * push
  a.y -= ny * push
  b.x += nx * push
  b.y += ny * push
  if (rel <= 0) return 0
  const j = ((1 + RESTITUTION) * rel) / (1 / ma + 1 / mb)
  a.vx -= (j / ma) * nx
  a.vy -= (j / ma) * ny
  b.vx += (j / mb) * nx
  b.vy += (j / mb) * ny
  return rel
}

const radius = (p: MPin) => (p.state === 'standing' ? PIN_R : DOWN_R)

function knock(p: MPin, speed: number) {
  if (p.state === 'standing' && speed > KNOCK_SPEED) p.state = 'down'
}

function copy(roll: Roll): MRoll {
  return {
    tick: roll.tick,
    quiet: roll.quiet,
    done: roll.done,
    ball: { ...roll.ball },
    pins: roll.pins.map((p) => ({ ...p })),
  }
}

/** One tick, in place. Only ever applied to a private copy. */
function advance(sim: MRoll) {
  if (sim.done) return
  sim.tick++
  const b = sim.ball
  if (!b.gone) {
    b.x += b.vx * DT
    b.y += b.vy * DT
    // Once its middle crosses the edge, the ball drops into the gutter and
    // runs straight down it, past the pins without touching any.
    if (!b.gutter && Math.abs(b.x) > LANE_HALF) {
      b.gutter = true
      b.x = Math.sign(b.x) * (LANE_HALF + GUTTER / 2)
      b.vx = 0
      b.vy = BALL_SPEED
    }
    if (b.y > PIT_Y + BALL_R) b.gone = true
  }
  for (const p of sim.pins) {
    if (p.state !== 'down') continue
    const s = Math.hypot(p.vx, p.vy)
    if (s > 0) {
      const k = Math.max(0, s - FRICTION * DT) / s
      p.vx *= k
      p.vy *= k
    }
    p.x += p.vx * DT
    p.y += p.vy * DT
    // Off the side, into the pit, or back up the lane: swept away.
    if (Math.abs(p.x) > LANE_HALF || p.y > PIT_Y || p.y < HEAD_Y - 24) {
      p.state = 'gone'
    }
  }
  if (!b.gone && !b.gutter) {
    for (const p of sim.pins) {
      if (p.state === 'gone') continue
      const rel = collide(b, BALL_MASS, BALL_R, p, PIN_MASS, radius(p))
      if (rel > 0) {
        p.byBall = true
        knock(p, rel)
      }
    }
  }
  const live = sim.pins.filter((p) => p.state !== 'gone')
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const p = live[i]
      const q = live[j]
      // Two standing pins never push each other: nothing is moving.
      if (p.state === 'standing' && q.state === 'standing') continue
      const rel = collide(p, PIN_MASS, radius(p), q, PIN_MASS, radius(q))
      if (rel > 0) {
        knock(p, rel)
        knock(q, rel)
      }
    }
  }
  for (const p of sim.pins) {
    if (p.state !== 'standing') continue
    // Brushed but not knocked down: it stays standing on its spot, going
    // nowhere -- so the pins left for the next ball are exactly where they
    // were drawn at the end of this one.
    const home = spot(p.id)
    p.x = home.x
    p.y = home.y
    p.vx = 0
    p.vy = 0
  }
  const moving = sim.pins.some(
    (p) => p.state === 'down' && Math.hypot(p.vx, p.vy) > 1,
  )
  const ballBusy = !b.gone
  sim.quiet = !moving && !ballBusy ? sim.quiet + 1 : 0
  if (sim.quiet >= QUIET_TICKS || sim.tick >= MAX_TICKS) sim.done = true
}

/** The roll one tick later. The roll passed in is left untouched. */
export function stepRoll(roll: Roll): Roll {
  const next = copy(roll)
  advance(next)
  return next
}

/** The pins still standing. While a roll is in flight, so far. */
export function standingAfter(roll: Roll): PinId[] {
  return roll.pins.filter((p) => p.state === 'standing').map((p) => p.id)
}

/**
 * Plays a whole delivery out to the end. Bounded: never more than
 * `MAX_TICKS` ticks, which is what lets Hard try many of these per spare.
 */
export function runRoll(
  standing: readonly PinId[],
  board: number,
  angle: number,
): Roll {
  const sim = copy(newRoll(standing, board, angle))
  while (!sim.done) advance(sim)
  return sim
}

export const clampBoard = (b: number) =>
  Math.max(-MAX_BOARD, Math.min(MAX_BOARD, Math.round(b)))

export const clampAngle = (a: number) =>
  Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, a))

/** The rack at rest, as pins to draw: `standing` up, the rest cleared away. */
export function rackPins(standing: readonly PinId[]): Pin[] {
  return PIN_SPOTS.map((s) => ({
    id: s.id,
    x: s.x,
    y: s.y,
    vx: 0,
    vy: 0,
    state: standing.includes(s.id) ? 'standing' : 'gone',
    byBall: false,
  }))
}
