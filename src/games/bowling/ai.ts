import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  BOARD,
  boardX,
  clampAngle,
  clampBoard,
  HEAD_Y,
  MAX_ANGLE,
  MAX_BOARD,
  runRoll,
  spot,
  standingAfter,
  type PinId,
} from './lane'

export type { Difficulty, Rng } from '../shared/difficulty'

/**
 * Computer bowlers. None of them searches a game tree: each picks a line --
 * a start board and an aim -- and then misses it by its level's amount. Every
 * release, a computer's included, also gets the same wobble as a person's.
 *
 * The blurbs promise nothing perfect. Unlike Tic Tac Toe's Hard, which can
 * search to the end, the wobble alone means the best line still leaves pins
 * standing about three times in ten.
 */
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Rolls from anywhere, at any angle. Plenty of gutter balls.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Aims straight at the head pin from near the centre.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Plays the pocket, give or take a board.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Plays the pocket tightly and works out its spares. Beatable.',
  },
]

/** A start board and an aim, in degrees. */
export interface Line {
  readonly board: number
  readonly angle: number
}

/** Up to this far either way, in degrees, on every release. */
export const WOBBLE = 0.75

/** The angle actually rolled: the aim, nudged by the release wobble. */
export function release(angle: number, rng: Rng): number {
  return angle + (rng() * 2 - 1) * WOBBLE
}

/**
 * The pocket from the right: 10 boards right of centre, angled left so the
 * ball meets the 1 and 3 pins together.
 */
export const POCKET: Line = { board: 10, angle: -5.25 }

/** How far each level misses the line it meant, before the wobble. */
const SPREAD: Record<Difficulty, { angle: number; boards: number }> = {
  'very-easy': { angle: 0, boards: 0 },
  easy: { angle: 1.6, boards: 3 },
  medium: { angle: 0.7, boards: 1 },
  hard: { angle: 0.25, boards: 0 },
}

/** The angle from `board` on the foul line to `x` across the head pin's row. */
export function angleTo(board: number, x: number): number {
  return (Math.atan2(x - boardX(board), HEAD_Y) * 180) / Math.PI
}

/** A standard normal sample, so most misses are small and a few are large. */
function gauss(rng: Rng): number {
  const u = Math.max(rng(), 1e-9)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}

/** The standing pin nearest the bowler, ties going to the one nearest centre. */
export function keyPin(standing: readonly PinId[]): PinId {
  return [...standing].sort((a, b) => {
    const p = spot(a)
    const q = spot(b)
    return p.row - q.row || Math.abs(p.x) - Math.abs(q.x)
  })[0]
}

/**
 * Hard's spare search: a fixed set of lines across the lane, each tried with a
 * little wobble either way through its own copy of the pin rules. Bounded at
 * `HARD_TRIALS` rolls of at most `MAX_TICKS` ticks each.
 */
export const HARD_BOARDS = [-12, -8, -4, 0, 4, 8, 12] as const
export const HARD_ANGLE_STEP = 0.5
export const HARD_WOBBLES = [-0.5, 0, 0.5] as const
export const HARD_TRIALS =
  HARD_BOARDS.length *
  ((2 * MAX_ANGLE) / HARD_ANGLE_STEP + 1) *
  HARD_WOBBLES.length

export function hardSpareLine(standing: readonly PinId[]): Line {
  let best: Line = { board: 0, angle: 0 }
  let bestDown = -1
  const steps = (2 * MAX_ANGLE) / HARD_ANGLE_STEP
  for (const board of HARD_BOARDS) {
    for (let s = 0; s <= steps; s++) {
      const angle = -MAX_ANGLE + s * HARD_ANGLE_STEP
      let down = 0
      for (const w of HARD_WOBBLES) {
        const left = standingAfter(runRoll(standing, board, angle + w)).length
        down += standing.length - left
      }
      if (down > bestDown) {
        best = { board, angle }
        bestDown = down
      }
    }
  }
  return best
}

/** What a level is trying to roll at this rack, before its error. */
export function intendedLine(
  level: Difficulty,
  standing: readonly PinId[],
): Line {
  const full = standing.length === 10
  if (level === 'very-easy' || level === 'easy') {
    // Straight at the head pin on a full rack; at the middle of what's left
    // on a spare.
    const xs = standing.map((id) => spot(id).x)
    const target = full ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length
    return { board: 0, angle: angleTo(0, target) }
  }
  if (full) return POCKET
  if (level === 'hard') return hardSpareLine(standing)
  // Medium's spare: from the other side of the lane, at the nearest pin.
  const key = spot(keyPin(standing))
  const board = clampBoard(-key.x / BOARD / 2)
  return { board, angle: angleTo(board, key.x) }
}

/**
 * The computer's chosen line, misses included -- but not the release wobble,
 * which is applied as the ball leaves the hand, for computers and people
 * alike.
 */
export function computerLine(
  level: Difficulty,
  standing: readonly PinId[],
  rng: Rng,
): Line {
  if (level === 'very-easy') {
    // Anywhere a person could choose: any board, any aim on a quarter degree.
    return {
      board: Math.floor(rng() * (2 * MAX_BOARD + 1)) - MAX_BOARD,
      angle: Math.round((rng() * 2 - 1) * MAX_ANGLE * 4) / 4,
    }
  }
  const line = intendedLine(level, standing)
  const spread = SPREAD[level]
  const boardMiss = spread.boards
    ? Math.round((rng() * 2 - 1) * spread.boards)
    : 0
  return {
    board: clampBoard(line.board + boardMiss),
    angle: clampAngle(line.angle + gauss(rng) * spread.angle),
  }
}
