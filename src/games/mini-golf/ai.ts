import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import type { Hole, Point, Segment } from './course'
import { holeOf, type Game } from './game'
import {
  FRICTION,
  inWater,
  MAX_SPEED,
  MIN_SPEED,
  simulate,
  type ShotResult,
} from './physics'

export type { Difficulty, Rng } from '../shared/difficulty'

/**
 * The computer players. Each one aims and strikes exactly as a person would --
 * a direction and a strength -- and sees nothing a person could not: the
 * course, the ball and the gates. All of their errors come from the `Rng`
 * they are handed, so the same seed always produces the same shots.
 */
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb:
      'Aims straight at the cup, walls and water or not, and wobbles a lot.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Knows the way round, but putts as if the course were flat.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Tries ten strengths along its line and picks the best.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Searches hundreds of shots and times the gates. Strong, not perfect.',
  },
]

export interface Shot {
  /** Direction in radians, 0 pointing right and growing clockwise. */
  angle: number
  /** Strength, 0 (softest) to 1 (firmest). */
  power: number
}

const DEG = Math.PI / 180

/**
 * How unsteady each level's hand is: the largest error in aim, in degrees,
 * and in strength, as a share of the intended strength.
 */
export const WOBBLE: Record<Difficulty, { aim: number; power: number }> = {
  'very-easy': { aim: 25, power: 0.4 },
  easy: { aim: 8, power: 0.2 },
  medium: { aim: 5, power: 0.1 },
  hard: { aim: 2, power: 0.04 },
}

/** Hard's fan: 37 lines two degrees apart, times 8 strengths -- 296 tries. */
export const HARD_LINES = 37
export const HARD_STRENGTHS = 8
/** Tries per slice of work, between which the planner yields to the page. */
export const TRIES_PER_SLICE = 12

/** Does the stroke from a to b cross wall `s`? */
function crosses(a: Point, b: Point, s: Segment): boolean {
  const d1x = b.x - a.x
  const d1y = b.y - a.y
  const d2x = s.x2 - s.x1
  const d2y = s.y2 - s.y1
  const den = d1x * d2y - d1y * d2x
  if (Math.abs(den) < 1e-12) return false
  const t = ((s.x1 - a.x) * d2y - (s.y1 - a.y) * d2x) / den
  const u = ((s.x1 - a.x) * d1y - (s.y1 - a.y) * d1x) / den
  return t > 0 && t < 1 && u >= 0 && u <= 1
}

/** A straight line from a to b crosses no wall and no water. */
export function clearLine(hole: Hole, a: Point, b: Point): boolean {
  if (hole.walls.some((s) => crosses(a, b, s))) return false
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y))
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n
    const y = a.y + ((b.y - a.y) * i) / n
    if (inWater(hole, x, y)) return false
  }
  return true
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * The furthest point along the hole's route -- its waypoints, then the cup --
 * that the ball can see in a clear line. `cup` says whether that is the cup.
 */
export function routeTarget(
  hole: Hole,
  from: Point,
): { point: Point; cup: boolean } {
  const points = [...hole.route, hole.cup]
  for (let i = points.length - 1; i >= 0; i--) {
    if (dist(from, points[i]) > 6 && clearLine(hole, from, points[i])) {
      return { point: points[i], cup: i === points.length - 1 }
    }
  }
  return { point: points[0], cup: points.length === 1 }
}

/**
 * How far the ball still has to go, following the route from the furthest
 * point it can see. Used to rank where a shot leaves the ball.
 */
export function routeDistance(hole: Hole, from: Point): number {
  const points = [...hole.route, hole.cup]
  let best = Infinity
  for (let i = 0; i < points.length; i++) {
    if (!clearLine(hole, from, points[i])) continue
    let d = dist(from, points[i])
    for (let j = i; j < points.length - 1; j++) {
      d += dist(points[j], points[j + 1])
    }
    best = Math.min(best, d)
  }
  return best === Infinity ? 1000 : best
}

/**
 * The strength that would roll a ball `distance` on flat grass and arrive at
 * `arriveAt` speed -- the guess a player makes who ignores sand and ramps.
 */
export function flatPower(distance: number, arriveAt: number): number {
  const v = Math.sqrt(arriveAt * arriveAt + 2 * FRICTION * distance)
  return Math.max(0, Math.min(1, (v - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)))
}

/** A gentle arrival speed at the cup, comfortably below what it catches. */
const CUP_ARRIVAL = 20

/** Error in [-spread, spread], more often small than large. */
function noise(rng: Rng, spread: number): number {
  return (rng() + rng() - 1) * spread
}

/** Lower is better. Holing out beats everything; water is worst of all. */
function rank(hole: Hole, r: ShotResult, target: Point | null): number {
  if (r.outcome === 'holed') return -1
  if (r.outcome === 'water' || r.outcome === 'timeout') return 1e6
  const at = { x: r.x, y: r.y }
  return target ? dist(at, target) : routeDistance(hole, at)
}

/**
 * Plans one computer stroke, to be struck on frame `atFrame`. A generator so
 * the page can spread Hard's search over several slices of work: it yields
 * between batches of tries and returns the shot.
 */
export function* planShot(
  game: Game,
  level: Difficulty,
  atFrame: number,
  rng: Rng,
): Generator<void, Shot, void> {
  const hole = holeOf(game)
  const ball = { x: game.ball.x, y: game.ball.y }
  let angle: number
  let power: number

  if (level === 'very-easy') {
    angle = Math.atan2(hole.cup.y - ball.y, hole.cup.x - ball.x)
    power = flatPower(dist(ball, hole.cup), CUP_ARRIVAL)
  } else {
    const target = routeTarget(hole, ball)
    angle = Math.atan2(target.point.y - ball.y, target.point.x - ball.x)
    power = flatPower(dist(ball, target.point), target.cup ? CUP_ARRIVAL : 0)

    if (level === 'medium') {
      // Ten strengths along the chosen line, played forward, so sand and
      // ramps are allowed for. The line itself is never searched, so a gate
      // is only got past by luck of strength.
      let best = Infinity
      for (let q = 0; q < 10; q++) {
        const p = 0.08 + q * 0.08
        const r = simulate(hole, ball, angle, p, atFrame)
        const score = rank(hole, r, target.cup ? null : target.point)
        if (score < best) {
          best = score
          power = p
        }
      }
    } else if (level === 'hard') {
      // A fan of lines and strengths round the route, each played forward
      // from the exact frame it will be struck on -- so it times the gates.
      // One stroke deep only, and bounded at HARD_LINES * HARD_STRENGTHS.
      const base = angle
      const half = (HARD_LINES - 1) / 2
      let best = Infinity
      let tries = 0
      for (let k = -half; k <= half; k++) {
        for (let q = 0; q < HARD_STRENGTHS; q++) {
          const a = base + k * 2 * DEG
          const p = 0.15 + q * 0.1
          const r = simulate(hole, ball, a, p, atFrame)
          const score =
            r.outcome === 'holed'
              ? -1000 + Math.abs(k) + q
              : rank(hole, r, null)
          if (score < best) {
            best = score
            angle = a
            power = p
          }
          if (++tries % TRIES_PER_SLICE === 0) yield
        }
      }
    }
  }

  const wobble = WOBBLE[level]
  return {
    angle: angle + noise(rng, wobble.aim) * DEG,
    power: Math.max(0, Math.min(1, power * (1 + noise(rng, wobble.power)))),
  }
}

/** Runs `planShot` to the end in one go. Tests and the quick levels use it. */
export function chooseShot(
  game: Game,
  level: Difficulty,
  atFrame: number,
  rng: Rng,
): Shot {
  const plan = planShot(game, level, atFrame, rng)
  let r = plan.next()
  while (!r.done) r = plan.next()
  return r.value
}

/** Seeded generator for a round's computer errors (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
