import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { targetPoint, type Point, type TargetId } from './board'

export type { Difficulty, Rng } from '../shared/difficulty'

// Darts can't be searched to the end: even the right target can be missed.
// So no level promises perfection, and the levels differ in grouping as much
// as in choice of target.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Aims at the big single 20 and scatters like a beginner.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Goes for treble 20, but rarely hits it.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'A tight group, and finishes most legs once it is on a double.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Tight darts and smart finishes. Strong, but beatable.',
  },
]

/**
 * How widely each level's darts land around its aim: the standard deviation
 * of the scatter, in board units, along each axis. A treble ring is 8 units
 * thick and the scoring area 170 in radius, so Very Easy strays into
 * neighbouring numbers and sometimes off the board, while Hard groups within
 * a treble box or so.
 */
export const SCATTER: Record<Difficulty, number> = {
  'very-easy': 32,
  easy: 22,
  medium: 14,
  hard: 8,
}

/** A score one dart can finish: an even number up to double 20, or the bull. */
export function isOneDartFinish(remaining: number): boolean {
  return (
    remaining === 50 ||
    (remaining >= 2 && remaining <= 40 && remaining % 2 === 0)
  )
}

/** How many times `n` can be halved and stay whole. 32 → 5, 40 → 3. */
export function halvings(n: number): number {
  let count = 0
  while (n > 0 && n % 2 === 0) {
    n /= 2
    count++
  }
  return count
}

/**
 * The single that leaves the friendliest double: the one that can be halved
 * most often (32, then 16, then 40 and so on), so a dart that lands in the
 * single half of that double still leaves another double. Ties go to the
 * larger double.
 */
export function setUpSingle(remaining: number): TargetId {
  let best: { single: number; score: number } | null = null
  for (let single = 20; single >= 1; single--) {
    const left = remaining - single
    if (!isOneDartFinish(left) || left === 50) continue
    const score = halvings(left) * 100 + left
    if (best === null || score > best.score) best = { single, score }
  }
  return `S${best?.single ?? 1}`
}

/** The treble 20, or treble 19 when treble 20 would leave exactly 1. */
function trebleTwenty(remaining: number): TargetId {
  return remaining - 60 === 1 ? 'T19' : 'T20'
}

/** Where the computer aims its next dart, given what it has left. */
export function chooseTarget(
  remaining: number,
  difficulty: Difficulty,
): TargetId {
  if (isOneDartFinish(remaining)) {
    return remaining === 50 ? 'bull' : `D${remaining / 2}`
  }
  if (remaining <= 60) return setUpSingle(remaining)

  switch (difficulty) {
    case 'very-easy':
      return 'S20'
    case 'easy':
      // Easy doesn't know the treble 19 trick; on 61 it falls back on the
      // single 20 rather than bust itself on 1.
      return remaining - 60 === 1 ? 'S20' : 'T20'
    case 'medium':
      return trebleTwenty(remaining)
    case 'hard':
      // Look for a treble that leaves a one-dart finish (treble 19 on 97,
      // leaving 40) before falling back on treble 20.
      for (let n = 20; n >= 10; n--) {
        if (isOneDartFinish(remaining - 3 * n)) return `T${n}`
      }
      return trebleTwenty(remaining)
  }
}

/** A standard normal sample, by the Box-Muller transform. */
export function gaussian(rng: Rng): number {
  const u = 1 - rng() // (0, 1], so the log is finite
  const v = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** `point` moved by a random scatter of `sigma` units along each axis. */
export function scatter(point: Point, sigma: number, rng: Rng): Point {
  return {
    x: point.x + gaussian(rng) * sigma,
    y: point.y + gaussian(rng) * sigma,
  }
}

/** Where the computer's dart lands when it aims at `target`. */
export function computerThrow(
  target: TargetId,
  difficulty: Difficulty,
  rng: Rng,
): Point {
  return scatter(targetPoint(target), SCATTER[difficulty], rng)
}
