import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  canPlace,
  freeSpot,
  legalTargets,
  onEight,
  placeCue,
  callPocket,
  resolve,
  type Game,
} from './game'
import {
  BALL_DIAMETER,
  BALL_RADIUS,
  DEGREE,
  HEAD_SPOT,
  HEAD_STRING,
  LENGTH,
  pathClear,
  POCKETS,
  rotate,
  runToRest,
  strike,
  unit,
  WIDTH,
  type Ball,
  type Vec,
} from './table'

export type { Difficulty, Rng } from '../shared/difficulty'

// Pool can't be searched to the end, and the computer only plans one shot
// ahead with a little wobble on every aim, so Hard is strong but beatable and
// the blurb says so -- unlike Tic Tac Toe's.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Rolls at any ball it may hit, with no pocket in mind.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Takes the easiest pot, with no thought for the cue ball.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Tries a few pots first and avoids the ones that foul.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Plays for position. Strong, but beatable.',
  },
]

/** The most each level aims off by, in degrees, either way. */
export const WOBBLE: Record<Difficulty, number> = {
  'very-easy': 6,
  easy: 2,
  medium: 1,
  hard: 1 / 3,
}

/** How many pots each level tries on a private copy of the table. */
export const TRIAL_BUDGET: Record<Difficulty, number> = {
  'very-easy': 0,
  easy: 0,
  medium: 6,
  hard: 30,
}

/** Everything the computer decides for one shot. */
export interface Plan {
  /** Where it puts the cue ball, when it has ball in hand. */
  readonly place: Vec | null
  /** The pocket it calls for the 8, when it is on the 8. */
  readonly call: number | null
  readonly aim: Vec
  readonly power: number
}

/** A straight pot: the target ball, a pocket, and the cue's line to it. */
export interface Pot {
  readonly target: number
  readonly pocket: number
  readonly aim: Vec
  readonly power: number
  /** Lower is easier. */
  readonly difficulty: number
}

/**
 * The legal balls the cue ball may be sent at first. After a scratch on the
 * break, those lying behind the head string are out.
 */
function targets(game: Game): Ball[] {
  const all = legalTargets(game)
  return game.kitchenRule ? all.filter((b) => b.y < HEAD_STRING) : all
}

/**
 * Every straight pot on: a clear line from the object ball to a pocket, a
 * clear line from the cue ball to the ghost-ball spot behind it, and a cut no
 * thinner than about seventy degrees. Easiest first.
 */
export function pots(game: Game): Pot[] {
  const cue = game.balls[0]
  const out: Pot[] = []
  for (const t of targets(game)) {
    POCKETS.forEach((p, pocket) => {
      const toPocket = unit(p.x - t.x, p.y - t.y)
      const pocketDistance = Math.sqrt((p.x - t.x) ** 2 + (p.y - t.y) ** 2)
      const ghost = {
        x: t.x - toPocket.x * BALL_DIAMETER,
        y: t.y - toPocket.y * BALL_DIAMETER,
      }
      if (
        ghost.x < BALL_RADIUS ||
        ghost.x > WIDTH - BALL_RADIUS ||
        ghost.y < BALL_RADIUS ||
        ghost.y > LENGTH - BALL_RADIUS
      ) {
        return
      }
      const aim = unit(ghost.x - cue.x, ghost.y - cue.y)
      const cos = aim.x * toPocket.x + aim.y * toPocket.y
      if (cos < 0.3) return
      if (!pathClear(game.balls, t, p, [t.id, 0])) return
      if (!pathClear(game.balls, cue, ghost, [0, t.id])) return
      const cueDistance = Math.sqrt(
        (ghost.x - cue.x) ** 2 + (ghost.y - cue.y) ** 2,
      )
      const power = Math.max(
        18,
        Math.min(85, 14 + (cueDistance + pocketDistance / cos) * 0.45),
      )
      out.push({
        target: t.id,
        pocket,
        aim,
        power,
        difficulty: cueDistance + pocketDistance * 1.5 + (1 - cos) * 120,
      })
    })
  }
  return out.sort((a, b) => a.difficulty - b.difficulty)
}

/** With ball in hand: the cue-ball spot that leaves the easiest straight pot. */
export function placeForPot(game: Game): Vec | null {
  let best: { x: number; y: number; score: number } | null = null
  for (const t of targets(game)) {
    for (const p of POCKETS) {
      const u = unit(p.x - t.x, p.y - t.y)
      for (const back of [6, 10, 14, 20]) {
        const x = t.x - u.x * (BALL_DIAMETER + back)
        const y = t.y - u.y * (BALL_DIAMETER + back)
        if (!canPlace(game, x, y)) continue
        const placed = placeCue(game, x, y)
        if (!pathClear(placed.balls, t, p, [t.id, 0])) continue
        if (!pathClear(placed.balls, { x, y }, t, [0, t.id])) continue
        const score = back + Math.sqrt((p.x - t.x) ** 2 + (p.y - t.y) ** 2)
        if (!best || score < best.score) best = { x, y, score }
      }
    }
  }
  return best && { x: best.x, y: best.y }
}

function randomSpot(game: Game, rng: Rng): Vec {
  for (let i = 0; i < 200; i++) {
    const x = BALL_RADIUS + rng() * (WIDTH - BALL_DIAMETER)
    const y =
      game.inHand === 'kitchen'
        ? HEAD_STRING + rng() * (LENGTH - BALL_RADIUS - HEAD_STRING)
        : BALL_RADIUS + rng() * (LENGTH - BALL_DIAMETER)
    if (canPlace(game, x, y)) return { x, y }
  }
  return freeSpot(game)
}

function nearestPocket(ball: Ball): number {
  let best = 0
  POCKETS.forEach((p, i) => {
    const d = (p.x - ball.x) ** 2 + (p.y - ball.y) ** 2
    const b = POCKETS[best]
    if (d < (b.x - ball.x) ** 2 + (b.y - ball.y) ** 2) best = i
  })
  return best
}

/** Puts the plan's cue ball and call on the table, ready to strike. */
export function applyPlan(game: Game, plan: Plan): Game {
  let next = game
  if (plan.place) next = placeCue(next, plan.place.x, plan.place.y)
  if (plan.call !== null) next = callPocket(next, plan.call)
  return next
}

/** Plays a shot on a private copy of the table and returns the result. */
export function trial(game: Game, aim: Vec, power: number, rng: Rng): Game {
  return resolve(game, runToRest(strike(game.balls, aim, power)), rng)
}

/**
 * Scores a trial for the side that shot it: winning or losing the rack
 * dominates, a foul is heavily penalised, and keeping the table is good.
 * Hard also counts the pots left on for the next shot -- position play.
 */
function trialScore(before: Game, after: Game, hard: boolean): number {
  if (after.over) return after.over.winner === before.turn ? 1000 : -1000
  const r = after.report
  if (!r || r.kind !== 'shot') return -500 // a re-rack: never aim for one
  if (r.foul) return -300
  if (!r.kept) return 0
  return 200 + (hard ? Math.min(5, pots(after).length) * 15 : 0)
}

/**
 * Plans the computer's whole shot. Deterministic given `rng`, and bounded:
 * Hard plays at most {@link TRIAL_BUDGET} trial shots, Medium six, and each
 * trial is itself capped by the table's time limit.
 */
export function chooseShot(
  game: Game,
  level: Difficulty,
  rng: Rng = Math.random,
): Plan {
  const wobble = (v: Vec) => rotate(v, (rng() * 2 - 1) * WOBBLE[level] * DEGREE)

  if (game.isBreak) {
    const place = { x: HEAD_SPOT.x + (rng() * 2 - 1) * 4, y: HEAD_SPOT.y }
    const placed = placeCue(game, place.x, place.y)
    // At the apex: the object ball nearest the head end.
    const apex = placed.balls
      .filter((b) => b.id !== 0 && !b.down)
      .reduce((a, b) => (b.y > a.y ? b : a))
    return {
      place,
      call: null,
      aim: wobble(unit(apex.x - place.x, apex.y - place.y)),
      power: level === 'very-easy' ? 70 : 100,
    }
  }

  let table = game
  let place: Vec | null = null
  if (game.inHand) {
    const smart = level === 'medium' || level === 'hard'
    place = (smart && placeForPot(game)) || randomSpot(game, rng)
    table = placeCue(game, place.x, place.y)
  }
  const cue = table.balls[0]
  const on = pots(table)
  let pick: { aim: Vec; power: number; pocket: number | null } | null = null

  if (level === 'very-easy') {
    const ts = targets(table)
    if (ts.length) {
      const t = ts[Math.floor(rng() * ts.length)]
      pick = {
        aim: unit(t.x - cue.x, t.y - cue.y),
        power: 30 + rng() * 50,
        pocket: null,
      }
    }
  } else if (level === 'easy') {
    pick = on[0] ?? null
  } else if (on.length) {
    const hard = level === 'hard'
    const factors = hard ? [0.8, 1, 1.3] : [1]
    const pool = on.slice(0, TRIAL_BUDGET[level] / factors.length)
    let best = -Infinity
    for (const pot of pool) {
      for (const f of factors) {
        const power = Math.min(100, pot.power * f)
        const ready = mustCallFor(table) ? callPocket(table, pot.pocket) : table
        // The trial's own re-racks never matter, so any rng will do there.
        const after = trial(ready, pot.aim, power, () => 0)
        const score = trialScore(table, after, hard) - pot.difficulty
        if (score > best) {
          best = score
          pick = { aim: pot.aim, power, pocket: pot.pocket }
        }
      }
    }
  }

  if (!pick) {
    // No pot on: roll firmly into the nearest ball it may hit, so the shot is
    // at least legal.
    const ts = targets(table)
    let target: Ball | undefined = ts[0]
    let nearest = Infinity
    for (const b of ts) {
      const d = (b.x - cue.x) ** 2 + (b.y - cue.y) ** 2
      if (d < nearest && pathClear(table.balls, cue, b, [0, b.id])) {
        nearest = d
        target = b
      }
    }
    const aim = target ? unit(target.x - cue.x, target.y - cue.y) : unit(0, -1)
    pick = { aim, power: 55, pocket: null }
  }

  let call: number | null = null
  if (mustCallFor(table)) {
    call = pick.pocket ?? nearestPocket(table.balls[8])
  }
  return { place, call, aim: wobble(pick.aim), power: pick.power }
}

function mustCallFor(game: Game): boolean {
  return onEight(game, game.turn)
}
