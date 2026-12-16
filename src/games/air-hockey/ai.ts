import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  CENTRE_Y,
  GOAL_LEFT,
  GOAL_RIGHT,
  HOLD_LIMIT_TICKS,
  IDLE,
  LENGTH,
  MALLET_RADIUS,
  other,
  PUCK_RADIUS,
  TICKS_PER_SECOND,
  WIDTH,
  type Body,
  type Control,
  type Game,
  type Side,
  type Vec,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Slow, hangs back by its goal and only nudges a crawling puck.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Blocks straight shots, but a bank off a rail fools it.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Reads a single bank shot and aims for your goal.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Quick and aims for the gap. Strong, but a fast shot beats it.',
  },
]

/**
 * What each level is allowed. The computer reads the same table the player
 * sees, only late and only every `react` seconds, and moves under its own
 * speed limit -- the levels differ only in these numbers, never in the rules.
 */
export interface Level {
  /** Top mallet speed, table units per second. Always below the player's. */
  readonly speed: number
  /** Seconds between looks at the puck. */
  readonly react: number
  /** Rail bounces it can follow when guarding. */
  readonly bounces: number
  /** Aim error either side, in table units. */
  readonly jitter: number
}

export const LEVELS: Readonly<Record<Difficulty, Level>> = {
  'very-easy': { speed: 160, react: 0.4, bounces: 0, jitter: 50 },
  easy: { speed: 260, react: 0.25, bounces: 0, jitter: 30 },
  medium: { speed: 380, react: 0.12, bounces: 1, jitter: 12 },
  hard: { speed: 480, react: 0.06, bounces: 3, jitter: 4 },
}

/**
 * The computer's memory between ticks: the puck as it last saw it, how long
 * ago, and the aim error it drew then. Kept outside `Game` because it belongs
 * to the player, not the table.
 */
export interface Mind {
  readonly ticks: number
  readonly seen: Body | null
  readonly jitter: number
}

export const FRESH_MIND: Mind = { ticks: 0, seen: null, jitter: 0 }

/**
 * The table seen from `side`'s end, so the computer can reason as if its goal
 * were always at the bottom. Its own inverse.
 */
function own<T extends Vec & { vx?: number; vy?: number }>(
  side: Side,
  b: T,
): Body {
  const vx = b.vx ?? 0
  const vy = b.vy ?? 0
  return side === 0
    ? { x: b.x, y: b.y, vx, vy }
    : { x: b.x, y: LENGTH - b.y, vx, vy: -vy }
}

const LANE = WIDTH - 2 * PUCK_RADIUS

/** Folds a straight path back inside the side rails: where a bank lands. */
export function fold(x: number): number {
  let u = (x - PUCK_RADIUS) % (2 * LANE)
  if (u < 0) u += 2 * LANE
  return PUCK_RADIUS + (u > LANE ? 2 * LANE - u : u)
}

/** How many side-rail bounces a straight path to `x` takes. */
export function bounceCount(x: number): number {
  return x < PUCK_RADIUS
    ? Math.floor((PUCK_RADIUS - x) / LANE) + 1
    : Math.floor((x - PUCK_RADIUS) / LANE)
}

/**
 * Where to put the mallet to strike puck `p` towards `aim`: get behind it
 * first, then drive through it. A puck behind the mallet is gone round, not
 * swept into its own goal.
 */
function strike(p: Body, m: Body, aim: Vec): Vec {
  const ax = aim.x - p.x
  const ay = aim.y - p.y
  const al = Math.hypot(ax, ay) || 1
  const dx = ax / al
  const dy = ay / al
  const reach = PUCK_RADIUS + MALLET_RADIUS
  if (m.y < p.y - 2) {
    let sx = m.x < p.x ? -1 : 1
    const sideX = (s: number) => p.x + s * (reach + 6)
    if (sideX(sx) < MALLET_RADIUS || sideX(sx) > WIDTH - MALLET_RADIUS) {
      sx = -sx
    }
    return { x: sideX(sx), y: p.y + reach + 4 }
  }
  const tx = p.x - m.x
  const ty = p.y - m.y
  const tl = Math.hypot(tx, ty) || 1
  if ((tx * dx + ty * dy) / tl > 0.85 && tl < 50) {
    return { x: p.x + dx * 30, y: p.y + dy * 30 }
  }
  return { x: p.x - dx * (reach + 4), y: p.y - dy * (reach + 4) }
}

/**
 * Hard's aim: the side of the goal farther from the opponent's mallet, or a
 * single bank off a rail when that crosses the opponent's line wider of them.
 */
function hardAim(p: Body, opponent: Body): Vec {
  const options: number[] = []
  for (const gx of [GOAL_LEFT + 14, GOAL_RIGHT - 14]) {
    options.push(gx, 2 * PUCK_RADIUS - gx, 2 * (WIDTH - PUCK_RADIUS) - gx)
  }
  let best = options[0]
  let bestGap = -1
  for (const ax of options) {
    const t = (p.y - opponent.y) / Math.max(1, p.y)
    const cross = fold(p.x + (ax - p.x) * t)
    const gap = Math.abs(cross - opponent.x)
    if (bounceCount(ax) <= 1 && gap > bestGap) {
      bestGap = gap
      best = ax
    }
  }
  return { x: best, y: 0 }
}

/** Where to stand guard on the line in front of the goal. */
const DEFEND_Y = LENGTH - 35

function target(
  level: Difficulty,
  p: Body,
  m: Body,
  opponent: Body,
  held: number,
  jitter: number,
): Vec {
  const L = LEVELS[level]
  const inHalf = p.y > CENTRE_Y
  if (level === 'very-easy') {
    // Hangs back, drifting towards the puck; nudges it only while it crawls.
    if (inHalf && Math.hypot(p.vx, p.vy) < 60) return { x: p.x, y: p.y }
    return {
      x: WIDTH / 2 + (p.x - WIDTH / 2) * 0.5 + jitter * 0.3,
      y: LENGTH - 40,
    }
  }
  const coming = p.vy > 40
  const urgent = held > HOLD_LIMIT_TICKS * (level === 'hard' ? 0.4 : 0.6)
  const attack =
    inHalf && (!coming || urgent || (level === 'hard' && p.vy < 250))
  if (attack) {
    const aim =
      level === 'hard' ? hardAim(p, opponent) : { x: WIDTH / 2 + jitter, y: 0 }
    return strike(p, m, aim)
  }
  let x = p.x
  if (p.vy > 0) {
    const raw = p.x + (p.vx * (DEFEND_Y - p.y)) / p.vy
    // Beyond the rails it can read, it guesses the straight line.
    x = bounceCount(raw) <= L.bounces ? fold(raw) : raw
  }
  return {
    x: Math.min(GOAL_RIGHT + 20, Math.max(GOAL_LEFT - 20, x)),
    y: DEFEND_Y,
  }
}

/**
 * The computer's control for one tick. Deterministic given `rng`, and a few
 * dozen arithmetic operations at most, so it never holds up a frame.
 */
export function computerControl(
  game: Game,
  side: Side,
  level: Difficulty,
  mind: Mind,
  rng: Rng,
): { control: Control; mind: Mind } {
  // Nothing to read while the table waits to go live; look afresh after.
  if (game.wait > 0 || game.winner !== null) {
    return { control: IDLE, mind: FRESH_MIND }
  }
  const L = LEVELS[level]
  const due = Math.round(L.react * TICKS_PER_SECOND)
  const next: Mind =
    mind.seen === null || mind.ticks + 1 >= due
      ? {
          ticks: 0,
          seen: own(side, game.puck),
          jitter: (rng() * 2 - 1) * L.jitter,
        }
      : { ...mind, ticks: mind.ticks + 1 }
  const held = game.hold.side === side ? game.hold.ticks : 0
  const t = target(
    level,
    next.seen as Body,
    own(side, game.mallets[side]),
    own(side, game.mallets[other(side)]),
    held,
    next.jitter,
  )
  const to = side === 0 ? t : { x: t.x, y: LENGTH - t.y }
  return {
    control: { target: to, dir: { x: 0, y: 0 }, maxSpeed: L.speed },
    mind: next,
  }
}
