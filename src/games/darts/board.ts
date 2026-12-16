/**
 * The dartboard: where each area is, and what a dart landing at a point
 * scores. Pure geometry, no state.
 *
 * Coordinates are board units from the centre, x to the right and y upwards
 * (the drawing flips y). The scoring area is 170 units in radius, per the
 * standard proportions in the design doc.
 */

export interface Point {
  x: number
  y: number
}

/** The numbers clockwise from the top. */
export const ORDER: readonly number[] = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
]

/** Ring radii, in board units. A dart exactly on a ring counts inside it. */
export const RING = {
  bull: 6.35,
  outerBull: 15.9,
  trebleIn: 99,
  trebleOut: 107,
  doubleIn: 162,
  doubleOut: 170,
} as const

/** Degrees each number's wedge spans. */
export const WEDGE_DEGREES = 360 / ORDER.length

export type Area =
  'bull' | 'outer-bull' | 'single' | 'treble' | 'double' | 'miss'

export interface Hit {
  area: Area
  /** The wedge's number; `null` for the bulls and a miss. */
  number: number | null
  value: number
  /** True for the double ring and the bull: the darts that may finish. */
  double: boolean
  /** "Treble 20", "Outer bull", "Miss". */
  label: string
  /** "T20", "25", "Miss" -- the visit line's short form. */
  short: string
}

const BULL: Hit = {
  area: 'bull',
  number: null,
  value: 50,
  double: true,
  label: 'Bull',
  short: 'Bull',
}

const OUTER_BULL: Hit = {
  area: 'outer-bull',
  number: null,
  value: 25,
  double: false,
  label: 'Outer bull',
  short: '25',
}

const MISS: Hit = {
  area: 'miss',
  number: null,
  value: 0,
  double: false,
  label: 'Miss',
  short: 'Miss',
}

/**
 * The number whose wedge contains the point. Wedge `i` spans the half-open
 * range [i * 18 - 9, i * 18 + 9) degrees clockwise from the top, so a dart
 * exactly on a straight wire counts for the next number clockwise.
 */
export function numberAt(x: number, y: number): number {
  const degrees = (Math.atan2(x, y) * 180) / Math.PI
  const turned = (((degrees + WEDGE_DEGREES / 2) % 360) + 360) % 360
  return ORDER[Math.floor(turned / WEDGE_DEGREES) % ORDER.length]
}

export function hitAt(point: Point): Hit {
  const r = Math.hypot(point.x, point.y)
  if (r <= RING.bull) return BULL
  if (r <= RING.outerBull) return OUTER_BULL
  if (r > RING.doubleOut) return MISS

  const n = numberAt(point.x, point.y)
  if (r <= RING.trebleIn || (r > RING.trebleOut && r <= RING.doubleIn)) {
    return {
      area: 'single',
      number: n,
      value: n,
      double: false,
      label: `Single ${n}`,
      short: `S${n}`,
    }
  }
  if (r <= RING.trebleOut) {
    return {
      area: 'treble',
      number: n,
      value: 3 * n,
      double: false,
      label: `Treble ${n}`,
      short: `T${n}`,
    }
  }
  return {
    area: 'double',
    number: n,
    value: 2 * n,
    double: true,
    label: `Double ${n}`,
    short: `D${n}`,
  }
}

/**
 * A named place to aim: the bulls, or one area of one number. `S` is the
 * inner single (between the bull and the treble), `O` the outer single.
 */
export type TargetId =
  'bull' | 'outer-bull' | `${'S' | 'O' | 'T' | 'D'}${number}`

/** The middle of each kind of area, radially. */
const MIDDLE = {
  S: (RING.outerBull + RING.trebleIn) / 2,
  T: (RING.trebleIn + RING.trebleOut) / 2,
  O: (RING.trebleOut + RING.doubleIn) / 2,
  D: (RING.doubleIn + RING.doubleOut) / 2,
} as const

/** Where along the board the middle of a number's wedge points. */
export function wedgeAngle(n: number): number {
  return (ORDER.indexOf(n) * WEDGE_DEGREES * Math.PI) / 180
}

/** The middle of a target area: what the computer aims at, and the list. */
export function targetPoint(id: TargetId): Point {
  if (id === 'bull') return { x: 0, y: 0 }
  if (id === 'outer-bull') return { x: 0, y: (RING.bull + RING.outerBull) / 2 }
  const kind = id[0] as keyof typeof MIDDLE
  const angle = wedgeAngle(Number(id.slice(1)))
  const r = MIDDLE[kind]
  return { x: r * Math.sin(angle), y: r * Math.cos(angle) }
}

export function targetName(id: TargetId): string {
  if (id === 'bull') return 'Bull'
  if (id === 'outer-bull') return 'Outer bull'
  const kind = {
    S: 'Single',
    O: 'Outer single',
    T: 'Treble',
    D: 'Double',
  }[id[0] as keyof typeof MIDDLE]
  return `${kind} ${id.slice(1)}`
}

/** Every named target, for the list: the bulls, then 20 down to 1. */
export const TARGETS: readonly TargetId[] = [
  'bull',
  'outer-bull',
  ...[...ORDER]
    .sort((a, b) => b - a)
    .flatMap((n): TargetId[] => [`T${n}`, `D${n}`, `S${n}`, `O${n}`]),
]

/**
 * How far from the centre an aim point may sit: just outside the ring of
 * numbers, so a tap anywhere on the drawn board is honoured but the sight
 * never leaves it.
 */
export const AIM_LIMIT = 215

export function clampAim(point: Point): Point {
  const r = Math.hypot(point.x, point.y)
  if (r <= AIM_LIMIT) return point
  return { x: (point.x * AIM_LIMIT) / r, y: (point.y * AIM_LIMIT) / r }
}
