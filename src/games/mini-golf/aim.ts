import type { Point } from './course'
import { BALL_R } from './physics'

/**
 * Aiming: a direction and a strength, set by keyboard, buttons or a drag and
 * shown as a line from the ball. The line shows those two things only -- never
 * the path, the rebounds or where the ball will stop.
 */

export interface Aim {
  /** Radians, 0 pointing right and growing clockwise (y grows downwards). */
  angle: number
  /** 0 (softest) to 1 (firmest). */
  power: number
}

const DEG = Math.PI / 180

/** One press of an aim key or button, and its fine version with Shift. */
export const AIM_STEP = 5
export const AIM_FINE_STEP = 1
/** One press of a power key or button, and its fine version with Shift. */
export const POWER_STEP = 0.05
export const POWER_FINE_STEP = 0.01
/** Where the power starts for each new player's ball. */
export const DEFAULT_POWER = 0.4

/** A drag shorter than a ball's width cancels instead of striking. */
export const DRAG_CANCEL = 2 * BALL_R
/** A drag this long, in course units, is full strength. */
export const DRAG_FULL = 35

/** Pointing at the cup from `from`, at the default strength. */
export function aimAt(from: Point, to: Point): Aim {
  return {
    angle: Math.atan2(to.y - from.y, to.x - from.x),
    power: DEFAULT_POWER,
  }
}

export function turnAim(aim: Aim, degrees: number): Aim {
  return { ...aim, angle: aim.angle + degrees * DEG }
}

/** Changes the strength, kept within 0..1 and to whole percent. */
export function changePower(aim: Aim, delta: number): Aim {
  const power = Math.round((aim.power + delta) * 100) / 100
  return { ...aim, power: Math.max(0, Math.min(1, power)) }
}

/**
 * The aim a drag sets, like pulling a catapult: the ball goes the opposite
 * way to the drag, harder the further it is pulled. Only the drag's direction
 * and length matter, so it can start anywhere on the course. Returns `null`
 * for a drag too short to count, which cancels rather than strikes.
 */
export function dragAim(start: Point, end: Point): Aim | null {
  const dx = start.x - end.x
  const dy = start.y - end.y
  const length = Math.hypot(dx, dy)
  if (length < DRAG_CANCEL) return null
  return { angle: Math.atan2(dy, dx), power: Math.min(1, length / DRAG_FULL) }
}

/** The aim as a compass bearing, 0 straight up the course, 90 to the right. */
export function bearing(aim: Aim): number {
  const deg = Math.round(aim.angle / DEG + 90)
  return ((deg % 360) + 360) % 360
}

export function percent(aim: Aim): number {
  return Math.round(aim.power * 100)
}
