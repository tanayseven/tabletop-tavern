import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  angleTo,
  BASE_Y,
  CENTRE,
  clampAim,
  DECELERATION,
  COIN_RADIUS,
  firstFree,
  MAX_AIM,
  MAX_POWER,
  MAX_SPEED,
  MIN_POWER,
  MIN_SPEED,
  onBoard,
  other,
  pocketedOf,
  POCKETS,
  runToRest,
  SIZE,
  strike,
  STRIKER_RADIUS,
  strikerFits,
  X_MAX,
  X_MIN,
  type Game,
  type Seat,
  type Shot,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Hard is strong but beatable: carrom has endlessly many strokes and no shot
// can be known to be best, so this must not promise what Tic Tac Toe's does.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Strikes in a random direction.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Aims at a lined-up coin, by eye, and often misses.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Tries thirty shots in its head and plays the best.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Weighs many shots carefully. Strong, but beatable.',
  },
]

/** Trial strokes each level plays out in its head, at most. */
export const MEDIUM_TRIALS = 30
export const HARD_TRIALS = 120

/** How far each level's aim (degrees) and power (fraction) wander. */
const NOISE: Record<Difficulty, [number, number]> = {
  'very-easy': [0, 0],
  easy: [3, 0.12],
  medium: [1, 0.06],
  hard: [0.2, 0.02],
}

interface Candidate extends Shot {
  /** How promising the shot looks before trying it: higher is better. */
  quality: number
}

function powerFor(speed: number): number {
  const p = ((speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)) * 100
  return Math.round(Math.min(MAX_POWER, Math.max(5, p)))
}

/**
 * Lined-up shots: for each target and pocket, the spot the striker must hit
 * to send the coin that way, reached straight or off one cushion by aiming at
 * its mirror image in that cushion. Sorted most promising first.
 */
export function candidates(game: Game, seat: Seat): Candidate[] {
  const mine = game.colour[seat]
  const y = BASE_Y[seat]
  const rs = STRIKER_RADIUS
  const queenOk = game.queen.state === 'board' && pocketedOf(game, mine) > 0
  const targets = game.pieces.filter(
    (p) => p.kind === mine || (p.kind === 'Q' && queenOk),
  )
  type Mirror = [(gx: number, gy: number) => [number, number], number, number]
  const mirrors: [...Mirror, number][] = [
    [(gx, gy) => [gx, gy], 1, 1, 0],
    [(gx, gy) => [2 * rs - gx, gy], -1, 1, 300],
    [(gx, gy) => [2 * (SIZE - rs) - gx, gy], -1, 1, 300],
    [
      (gx, gy) => [gx, seat === 0 ? 2 * rs - gy : 2 * (SIZE - rs) - gy],
      1,
      -1,
      400,
    ],
  ]
  const xs: number[] = []
  for (let k = 0; k <= 16; k++) {
    const x = Math.round(X_MIN + ((X_MAX - X_MIN) * k) / 16)
    if (strikerFits(game, seat, x)) xs.push(x)
  }
  const out: Candidate[] = []
  for (const t of targets) {
    for (const [px, py] of POCKETS) {
      const length = Math.hypot(px - t.x, py - t.y)
      if (length < 1) continue
      const ux = (px - t.x) / length
      const uy = (py - t.y) / length
      // Where the striker's centre must be at the moment of contact.
      const gx = t.x - ux * (COIN_RADIUS + rs)
      const gy = t.y - uy * (COIN_RADIUS + rs)
      for (const [mirror, fx, fy, cost] of mirrors) {
        const [mx, my] = mirror(gx, gy)
        for (const x of xs) {
          const travel = Math.hypot(mx - x, my - y)
          if (travel < 1) continue
          // How squarely the striker arrives, after any bounce.
          const cos =
            ((mx - x) * fx * ux + (my - y) * fy * uy) / Math.max(travel, 1)
          if (cos < 0.45) continue
          const angle = Math.round(angleTo(seat, x, mx, my) * 10) / 10
          if (Math.abs(angle) > MAX_AIM) continue
          const coinSpeed = Math.sqrt(2 * DECELERATION * length) * 1.25 + 150
          const atContact = (coinSpeed / (1.39 * cos)) * (cost ? 1.4 : 1)
          const speed = Math.sqrt(
            atContact * atContact + 2 * DECELERATION * travel,
          )
          out.push({
            x,
            angle,
            power: powerFor(speed),
            quality: cos * 1000 - travel * 0.3 - length * 0.3 - cost,
          })
        }
      }
    }
  }
  return out.sort((a, b) => b.quality - a.quality)
}

/** A fan of plain strokes, for when few lined-up shots exist. */
function fan(game: Game, seat: Seat): Candidate[] {
  const fallback = firstFree(game, seat) ?? CENTRE
  const xs = [X_MIN, CENTRE, X_MAX].map((x) =>
    strikerFits(game, seat, x) ? x : fallback,
  )
  const out: Candidate[] = []
  for (const x of xs) {
    for (let angle = -80; angle <= 80; angle += 10) {
      for (const power of [35, 65]) out.push({ x, angle, power, quality: 0 })
    }
  }
  return out
}

/** How good the position after a trial stroke is for `seat`. */
export function evaluate(before: Game, after: Game, seat: Seat): number {
  if (after.boardOver) {
    return after.boardOver.winner === seat
      ? 1000 + after.boardOver.points
      : -1000
  }
  const mine = before.colour[seat]
  const theirs = before.colour[other(seat)]
  let s = (onBoard(before, mine) - onBoard(after, mine)) * 10
  s -= (onBoard(before, theirs) - onBoard(after, theirs)) * 6
  if (after.queen.state === 'covered' && before.queen.state !== 'covered') {
    s += after.queen.by === seat ? 25 : -25
  }
  if (after.queen.state === 'pending' && after.queen.by === seat) s += 8
  if (after.due[seat] > before.due[seat]) s -= 8
  if (after.turn === seat) s += 4
  return s
}

/** Plays a shot out in the head. */
export function simulate(game: Game, shot: Shot): Game {
  return runToRest(strike(game, shot))
}

/**
 * Plans one stroke for the player to move, a few trial strokes at a time so a
 * caller can spread the work across frames and never freeze the page. Call
 * `next` until it returns true; then `shot` is set.
 */
export interface Planner {
  next(budget: number): boolean
  readonly shot: Shot | null
  /** Trial strokes played out so far. */
  readonly trials: number
}

export function makePlanner(
  game: Game,
  difficulty: Difficulty,
  rng: Rng,
): Planner {
  const seat = game.turn
  let shot: Shot | null = null
  let trials = 0
  let list: Candidate[] = []
  let i = 0
  let best: Shot | null = null
  let bestScore = -Infinity
  const centreOrFree = () =>
    strikerFits(game, seat, CENTRE) ? CENTRE : (firstFree(game, seat) ?? CENTRE)

  const finish = (chosen: Shot) => {
    const [aimNoise, powerNoise] = NOISE[difficulty]
    const angle = chosen.angle + (rng() * 2 - 1) * aimNoise
    const power = chosen.power * (1 + (rng() * 2 - 1) * powerNoise)
    shot = {
      x: chosen.x,
      angle: clampAim(Math.round(angle * 10) / 10),
      power: Math.max(MIN_POWER, Math.min(MAX_POWER, Math.round(power))),
    }
  }

  if (!game.breakDone) {
    // Straight at the pack, hard; Very Easy at whatever power it likes.
    const x = centreOrFree()
    const power = difficulty === 'very-easy' ? 40 + Math.round(rng() * 40) : 85
    const angle = Math.round(angleTo(seat, x, CENTRE, CENTRE) * 10) / 10
    finish({ x, angle, power })
  } else if (difficulty === 'very-easy') {
    let x = centreOrFree()
    for (let k = 0; k < 40; k++) {
      const t = Math.round(X_MIN + rng() * (X_MAX - X_MIN))
      if (strikerFits(game, seat, t)) {
        x = t
        break
      }
    }
    finish({
      x,
      angle: Math.round((rng() * 2 - 1) * 600) / 10,
      power: 20 + Math.round(rng() * 60),
    })
  } else {
    list = candidates(game, seat)
    if (difficulty === 'easy') {
      const pool = list.length ? list.slice(0, 5) : fan(game, seat)
      finish(pool[Math.floor(rng() * pool.length)])
    } else {
      if (list.length < 12) list = list.concat(fan(game, seat))
      if (difficulty === 'medium') {
        list = list.slice(0, MEDIUM_TRIALS)
      } else {
        // Each of the best sixty, at its judged power and a third harder.
        list = list
          .slice(0, HARD_TRIALS / 2)
          .flatMap((c) => [
            c,
            { ...c, power: Math.min(MAX_POWER, Math.round(c.power * 1.3)) },
          ])
      }
    }
  }

  return {
    next(budget: number) {
      while (shot === null && budget-- > 0) {
        const c = list[i++]
        trials++
        const score = evaluate(game, simulate(game, c), seat)
        if (score > bestScore) {
          bestScore = score
          best = c
        }
        if (i >= list.length) finish(best ?? c)
      }
      return shot !== null
    },
    get shot() {
      return shot
    },
    get trials() {
      return trials
    },
  }
}

/** Plans a whole stroke at once: for tests, and anywhere time doesn't matter. */
export function chooseShot(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Shot {
  const planner = makePlanner(game, difficulty, rng)
  while (!planner.next(HARD_TRIALS)) {
    // Bounded: every level plays out at most HARD_TRIALS strokes.
  }
  return planner.shot!
}
