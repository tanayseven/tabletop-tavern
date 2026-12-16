/**
 * The rules of Air Hockey: one puck, two mallets, a goal at each end.
 *
 * This is the app's first real-time game, so the rules are a physics step
 * rather than a move: `step` advances the table by exactly one tick of
 * `1 / TICKS_PER_SECOND` seconds, and the component calls it on a fixed rhythm
 * whatever the screen's refresh rate. Everything here is pure -- a `Game` is
 * never mutated, only replaced -- and nothing is random, so a test can drive
 * the table tick by tick from a fixed position and always see the same play.
 *
 * Distances are in table units, not pixels: the table is `WIDTH` across and
 * `LENGTH` long whatever its size on screen, which is what keeps the pace of
 * play the same at every window size. Side 0 (Player 1, "You") defends the
 * bottom goal at `y = LENGTH`; side 1 (Player 2 or the computer) defends the
 * top goal at `y = 0`.
 */

export type Side = 0 | 1

export const WIDTH = 200
export const LENGTH = 300
export const CENTRE_Y = LENGTH / 2

export const PUCK_RADIUS = 8
export const MALLET_RADIUS = 13
/** The goal mouth spans GOAL_LEFT..GOAL_RIGHT on both end rails. */
export const GOAL_LEFT = 65
export const GOAL_RIGHT = 135

export const TICKS_PER_SECOND = 120
export const DT = 1 / TICKS_PER_SECOND

/** Table units per second: a little over two table lengths. */
export const PUCK_MAX_SPEED = 700
/** The top speed of a dragged mallet. */
export const DRAG_MAX_SPEED = 500
/** Keyboard movement: a little under two thirds of the dragging top speed. */
export const KEY_SPEED = 320

/** Speed kept at a rail or a goal post. */
export const RAIL_RESTITUTION = 0.9
/** Speed kept off a still mallet. */
export const MALLET_RESTITUTION = 0.9
/** Speed kept per tick by a gliding puck. */
export const FRICTION = 0.9996

export const HOLD_LIMIT_TICKS = 7 * TICKS_PER_SECOND
/** The shot clock appears on the table from this many ticks on. */
export const HOLD_SHOWN_TICKS = 4 * TICKS_PER_SECOND
/** The "get ready" wait before every serve goes live. */
export const SERVE_WAIT_TICKS = TICKS_PER_SECOND

export const MATCH_LENGTHS = [3, 5, 7] as const
export type MatchLength = (typeof MATCH_LENGTHS)[number]
export const DEFAULT_MATCH_LENGTH: MatchLength = 7

/** Where the puck rests for a serve, the middle of the server's half. */
export const SERVE_Y: readonly [number, number] = [225, 75]
/** Each mallet's home spot, in front of its goal. */
export const HOME_Y: readonly [number, number] = [270, 30]

export interface Vec {
  readonly x: number
  readonly y: number
}

export interface Body extends Vec {
  readonly vx: number
  readonly vy: number
}

/**
 * What one mallet is being told to do this tick. A held direction (arrow keys,
 * W A S D) wins over a target; with neither the mallet stands still.
 *
 * `maxSpeed` is how the computer's slower levels limit themselves. It can only
 * lower the dragging top speed, never raise it, so no level gets a boost.
 */
export interface Control {
  readonly target: Vec | null
  readonly dir: Vec
  readonly maxSpeed?: number
}

export const IDLE: Control = { target: null, dir: { x: 0, y: 0 } }

/** The seven-second clock: whose half the puck is in, and for how long. */
export interface Hold {
  /** `null` while the puck's centre is exactly on the centre line. */
  readonly side: Side | null
  readonly ticks: number
}

export interface Game {
  readonly target: number
  /** Whoever won the toss. Play Again keeps it. */
  readonly firstServer: Side
  readonly server: Side
  readonly score: readonly [number, number]
  readonly puck: Body
  readonly mallets: readonly [Body, Body]
  readonly hold: Hold
  /** Ticks left of the "get ready" wait; play is live at 0. */
  readonly wait: number
  readonly winner: Side | null
  /** The goal last scored into, for the goal-mouth highlight. */
  readonly lastGoalInto: Side | null
  readonly tick: number
}

export type GameEvent =
  | { readonly type: 'serve'; readonly side: Side }
  | { readonly type: 'live' }
  | { readonly type: 'goal'; readonly scorer: Side }
  | { readonly type: 'foul'; readonly side: Side }
  | { readonly type: 'win'; readonly side: Side }

export interface StepResult {
  readonly game: Game
  readonly events: readonly GameEvent[]
}

export function other(side: Side): Side {
  return side === 0 ? 1 : 0
}

function home(side: Side): Body {
  return { x: WIDTH / 2, y: HOME_Y[side], vx: 0, vy: 0 }
}

/** The half the puck's centre is in; `null` exactly on the line. */
export function halfOf(y: number): Side | null {
  return y > CENTRE_Y ? 0 : y < CENTRE_Y ? 1 : null
}

/**
 * The table set for `server` to serve: puck at rest in the middle of their
 * half, both mallets home, and the one-second wait.
 */
function serveFrom(game: Game, server: Side): Game {
  return {
    ...game,
    server,
    puck: { x: WIDTH / 2, y: SERVE_Y[server], vx: 0, vy: 0 },
    mallets: [home(0), home(1)],
    hold: { side: server, ticks: 0 },
    wait: SERVE_WAIT_TICKS,
  }
}

export function newGame(
  target: number = DEFAULT_MATCH_LENGTH,
  firstServer: Side = 0,
): Game {
  return serveFrom(
    {
      target,
      firstServer,
      server: firstServer,
      score: [0, 0],
      puck: { x: WIDTH / 2, y: CENTRE_Y, vx: 0, vy: 0 },
      mallets: [home(0), home(1)],
      hold: { side: null, ticks: 0 },
      wait: 0,
      winner: null,
      lastGoalInto: null,
      tick: 0,
    },
    firstServer,
  )
}

export function isOver(game: Game): boolean {
  return game.winner !== null
}

export function speed(body: { readonly vx: number; readonly vy: number }) {
  return Math.hypot(body.vx, body.vy)
}

/**
 * Keeps a mallet wholly on the table and in its own half. Its centre may sit
 * on the centre line but not cross it; staying `MALLET_RADIUS` clear of the
 * end rail is also what keeps it out of its own goal mouth.
 */
export function clampMallet(p: Vec, side: Side): Vec {
  const x = Math.min(WIDTH - MALLET_RADIUS, Math.max(MALLET_RADIUS, p.x))
  const y =
    side === 0
      ? Math.min(LENGTH - MALLET_RADIUS, Math.max(CENTRE_Y, p.y))
      : Math.min(CENTRE_Y, Math.max(MALLET_RADIUS, p.y))
  return { x, y }
}

/** Moves towards `to` by at most `maxSpeed * DT`, then clamps. */
function moveToward(m: Body, side: Side, to: Vec, maxSpeed: number): Body {
  let dx = to.x - m.x
  let dy = to.y - m.y
  const d = Math.hypot(dx, dy)
  const limit = maxSpeed * DT
  if (d > limit) {
    dx *= limit / d
    dy *= limit / d
  }
  const p = clampMallet({ x: m.x + dx, y: m.y + dy }, side)
  return { ...p, vx: (p.x - m.x) / DT, vy: (p.y - m.y) / DT }
}

function steer(m: Body, side: Side, control: Control): Body {
  const { dir, target } = control
  if (dir.x !== 0 || dir.y !== 0) {
    const l = Math.hypot(dir.x, dir.y)
    const reach = KEY_SPEED * DT
    const to = { x: m.x + (dir.x / l) * reach, y: m.y + (dir.y / l) * reach }
    return moveToward(m, side, to, KEY_SPEED)
  }
  if (target) {
    const max = Math.min(control.maxSpeed ?? DRAG_MAX_SPEED, DRAG_MAX_SPEED)
    return moveToward(m, side, target, max)
  }
  return { ...m, vx: 0, vy: 0 }
}

/** Two mallets that meet push against each other and stop, rim to rim. */
function separate(
  a: Body,
  b: Body,
  before: readonly [Body, Body],
): [Body, Body] {
  const d = Math.hypot(a.x - b.x, a.y - b.y)
  if (d >= 2 * MALLET_RADIUS) return [a, b]
  const nx = d > 0 ? (a.x - b.x) / d : 0
  const ny = d > 0 ? (a.y - b.y) / d : 1
  const push = (2 * MALLET_RADIUS - d) / 2
  const pa = clampMallet({ x: a.x + nx * push, y: a.y + ny * push }, 0)
  const pb = clampMallet({ x: b.x - nx * push, y: b.y - ny * push }, 1)
  // Clamping can undo part of the push -- both may be pinned to the centre
  // line -- so finish it sideways, which the line never pins, shifting the
  // pair off a side rail if one of them would pass it.
  let fa = pa
  let fb = pb
  if (Math.hypot(pa.x - pb.x, pa.y - pb.y) < 2 * MALLET_RADIUS) {
    const need = Math.sqrt(
      Math.max(0, (2 * MALLET_RADIUS) ** 2 - (pa.y - pb.y) ** 2),
    )
    const sign = pa.x > pb.x || (pa.x === pb.x && nx >= 0) ? 1 : -1
    const mid = (pa.x + pb.x) / 2
    let ax = mid + (sign * need) / 2
    let bx = mid - (sign * need) / 2
    const lo = Math.min(ax, bx)
    const hi = Math.max(ax, bx)
    const shift =
      Math.max(0, MALLET_RADIUS - lo) -
      Math.max(0, hi - (WIDTH - MALLET_RADIUS))
    ax += shift
    bx += shift
    fa = { x: ax, y: pa.y }
    fb = { x: bx, y: pb.y }
  }
  const withVelocity = (p: Vec, was: Body): Body => ({
    ...p,
    vx: (p.x - was.x) / DT,
    vy: (p.y - was.y) / DT,
  })
  return [withVelocity(fa, before[0]), withVelocity(fb, before[1])]
}

/**
 * The puck off a mallet: reflected in the mallet's frame, so a still mallet
 * returns it a little slower and a moving one adds its own movement.
 */
function offMallet(p: Body, m: Body, side: Side): Body {
  let dx = p.x - m.x
  let dy = p.y - m.y
  let d = Math.hypot(dx, dy)
  if (d >= PUCK_RADIUS + MALLET_RADIUS) return p
  if (d === 0) {
    dx = 0
    dy = side === 0 ? -1 : 1
    d = 1
  }
  const nx = dx / d
  const ny = dy / d
  let vx = p.vx
  let vy = p.vy
  const rvx = p.vx - m.vx
  const rvy = p.vy - m.vy
  const vn = rvx * nx + rvy * ny
  if (vn < 0) {
    vx = m.vx + rvx - (1 + MALLET_RESTITUTION) * vn * nx
    vy = m.vy + rvy - (1 + MALLET_RESTITUTION) * vn * ny
  }
  const r = PUCK_RADIUS + MALLET_RADIUS
  return { x: m.x + nx * r, y: m.y + ny * r, vx, vy }
}

/**
 * The rails, the end rails either side of each goal mouth, and the two posts
 * at the corners of each mouth.
 */
function offRails(puck: Body): Body {
  let { x, y, vx, vy } = puck
  const R = PUCK_RADIUS
  if (x < R) {
    x = R
    if (vx < 0) vx = -vx * RAIL_RESTITUTION
  }
  if (x > WIDTH - R) {
    x = WIDTH - R
    if (vx > 0) vx = -vx * RAIL_RESTITUTION
  }
  for (const [lineY, dir] of [
    [0, -1],
    [LENGTH, 1],
  ] as const) {
    const reaches = dir === -1 ? y - R < 0 : y + R > LENGTH
    if (!reaches) continue
    if (x <= GOAL_LEFT || x >= GOAL_RIGHT) {
      // The end rail beside the mouth: a rail like any other.
      y = dir === -1 ? R : LENGTH - R
      if (vy * dir > 0) vy = -vy * RAIL_RESTITUTION
      continue
    }
    for (const postX of [GOAL_LEFT, GOAL_RIGHT]) {
      const dx = x - postX
      const dy = y - lineY
      const d = Math.hypot(dx, dy)
      if (d < R && d > 0) {
        const nx = dx / d
        const ny = dy / d
        const vn = vx * nx + vy * ny
        if (vn < 0) {
          vx -= (1 + RAIL_RESTITUTION) * vn * nx
          vy -= (1 + RAIL_RESTITUTION) * vn * ny
        }
        x = postX + nx * R
        y = lineY + ny * R
      }
    }
    // Once past the end line the puck is in the mouth, whose sides hold it.
    if (dir * (y - lineY) > 0) {
      if (x < GOAL_LEFT + R) {
        x = GOAL_LEFT + R
        if (vx < 0) vx = -vx * RAIL_RESTITUTION
      }
      if (x > GOAL_RIGHT - R) {
        x = GOAL_RIGHT - R
        if (vx > 0) vx = -vx * RAIL_RESTITUTION
      }
    }
  }
  return { x, y, vx, vy }
}

function capSpeed(p: Body): Body {
  const s = speed(p)
  if (s <= PUCK_MAX_SPEED) return p
  const k = PUCK_MAX_SPEED / s
  return { ...p, vx: p.vx * k, vy: p.vy * k }
}

/**
 * The goal the whole puck has passed into, if any. A puck only partly over the
 * end line is still in play.
 */
export function goalEntered(p: Vec): Side | null {
  if (p.x <= GOAL_LEFT || p.x >= GOAL_RIGHT) return null
  if (p.y < -PUCK_RADIUS) return 1
  if (p.y > LENGTH + PUCK_RADIUS) return 0
  return null
}

function scoreGoal(game: Game, into: Side): StepResult {
  const scorer = other(into)
  const score: [number, number] = [game.score[0], game.score[1]]
  score[scorer] += 1
  const scored: Game = { ...game, score, lastGoalInto: into }
  const goal: GameEvent = { type: 'goal', scorer }
  if (score[scorer] >= game.target) {
    return {
      game: {
        ...scored,
        winner: scorer,
        puck: { ...scored.puck, vx: 0, vy: 0 },
        mallets: [
          { ...scored.mallets[0], vx: 0, vy: 0 },
          { ...scored.mallets[1], vx: 0, vy: 0 },
        ],
      },
      events: [goal, { type: 'win', side: scorer }],
    }
  }
  // The player who was scored on serves.
  return {
    game: serveFrom(scored, into),
    events: [goal, { type: 'serve', side: into }],
  }
}

/**
 * One tick of play. A finished match ignores everything; during the "get
 * ready" wait nothing moves and the shot clock stands still.
 */
export function step(
  game: Game,
  controls: readonly [Control, Control],
): StepResult {
  if (isOver(game)) return { game, events: [] }
  const tick = game.tick + 1
  if (game.wait > 0) {
    const wait = game.wait - 1
    return {
      game: { ...game, tick, wait },
      events: wait === 0 ? [{ type: 'live' }] : [],
    }
  }

  const before = game.mallets
  const [m0, m1] = separate(
    steer(before[0], 0, controls[0]),
    steer(before[1], 1, controls[1]),
    before,
  )

  let puck: Body = {
    x: game.puck.x + game.puck.vx * DT,
    y: game.puck.y + game.puck.vy * DT,
    vx: game.puck.vx * FRICTION,
    vy: game.puck.vy * FRICTION,
  }
  puck = offMallet(puck, m0, 0)
  puck = offMallet(puck, m1, 1)
  puck = capSpeed(offRails(puck))

  const moved: Game = { ...game, tick, puck, mallets: [m0, m1] }

  const into = goalEntered(puck)
  if (into !== null) return scoreGoal(moved, into)

  const half = halfOf(puck.y)
  if (half !== game.hold.side) {
    return { game: { ...moved, hold: { side: half, ticks: 0 } }, events: [] }
  }
  if (half === null) return { game: moved, events: [] }
  const ticks = game.hold.ticks + 1
  if (ticks >= HOLD_LIMIT_TICKS) {
    // A foul: no score, and the other player serves.
    return {
      game: serveFrom(moved, other(half)),
      events: [
        { type: 'foul', side: half },
        { type: 'serve', side: other(half) },
      ],
    }
  }
  return { game: { ...moved, hold: { side: half, ticks } }, events: [] }
}

/** Whole seconds left on the shot clock, once it is worth showing. */
export function shotClock(game: Game): { side: Side; seconds: number } | null {
  const { side, ticks } = game.hold
  if (side === null || isOver(game) || game.wait > 0) return null
  if (ticks < HOLD_SHOWN_TICKS) return null
  return {
    side,
    seconds: Math.ceil((HOLD_LIMIT_TICKS - ticks) / TICKS_PER_SECOND),
  }
}

/** Live from a fixed position, for tests and fixtures. */
export function position(
  game: Game,
  fields: {
    puck?: Partial<Body>
    mallets?: readonly [Partial<Body>?, Partial<Body>?]
    score?: readonly [number, number]
    hold?: Hold
  },
): Game {
  const puck = { ...game.puck, ...fields.puck }
  const m = fields.mallets ?? []
  return {
    ...game,
    puck,
    mallets: [
      { ...game.mallets[0], ...m[0] },
      { ...game.mallets[1], ...m[1] },
    ],
    score: fields.score ?? game.score,
    hold: fields.hold ?? { side: halfOf(puck.y), ticks: 0 },
    wait: 0,
  }
}
