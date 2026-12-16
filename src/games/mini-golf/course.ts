/**
 * The built-in course: nine walled holes, each drawn in a square a hundred
 * units across, seen from above with y growing downwards (so "up the lane" is
 * towards smaller y).
 *
 * Everything here is data. The rules that act on it live in `physics.ts`, and
 * nothing in this file knows about players, strokes or turns.
 */

export interface Point {
  x: number
  y: number
}

/** An axis-aligned rectangle, top-left to bottom-right. */
export interface Rect {
  x1: number
  y1: number
  x2: number
  y2: number
}

/** A wall: a straight line the ball cannot pass. */
export interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
}

/**
 * A strip that pushes the ball downhill. `ax`/`ay` is the push, in course
 * units per second squared; it always beats grass friction, so a ball never
 * rests on a ramp.
 */
export interface Ramp {
  area: Rect
  ax: number
  ay: number
}

/**
 * A solid bar that slides back and forth along a horizontal strip, across the
 * gap in a dividing wall. Its left edge eases between `from` and `to` over
 * `period` seconds and back.
 */
export interface Gate {
  /** Centre line of the strip the gate slides along. */
  y: number
  /** Thickness, along y. */
  h: number
  /** Length, along x. */
  w: number
  from: number
  to: number
  period: number
}

export interface HoleSpec {
  name: string
  par: number
  /** The playable floor, as one or more polygons; their edges are walls. */
  floor: readonly (readonly Point[])[]
  /** Extra free-standing walls (the dividers either side of a gate's gap). */
  dividers?: readonly Segment[]
  /** Solid blocks standing on the floor; their edges are walls too. */
  blocks?: readonly Rect[]
  sand?: readonly Rect[]
  water?: readonly Rect[]
  ramps?: readonly Ramp[]
  gates?: readonly Gate[]
  tee: Point
  cup: Point
  /**
   * The sensible way round, as waypoints from tee towards the cup (the cup
   * itself is not listed). Only the computer players read it; a straight hole
   * has none.
   */
  route?: readonly Point[]
}

/** A hole with every optional list filled in and its walls worked out. */
export interface Hole extends Required<HoleSpec> {
  /** Floor edges, dividers and block edges together. */
  walls: readonly Segment[]
}

/** Course units across the square every hole is drawn in. */
export const COURSE_SIZE = 100

const p = (x: number, y: number): Point => ({ x, y })

/** The four corners of a rectangle, clockwise from top-left. */
export function box(x1: number, y1: number, x2: number, y2: number): Point[] {
  return [p(x1, y1), p(x2, y1), p(x2, y2), p(x1, y2)]
}

const rect = (x1: number, y1: number, x2: number, y2: number): Rect => ({
  x1,
  y1,
  x2,
  y2,
})

/** The four edges of a rectangle, as walls. */
export function rectEdges(r: Rect): Segment[] {
  return [
    { x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y1 },
    { x1: r.x2, y1: r.y1, x2: r.x2, y2: r.y2 },
    { x1: r.x2, y1: r.y2, x2: r.x1, y2: r.y2 },
    { x1: r.x1, y1: r.y2, x2: r.x1, y2: r.y1 },
  ]
}

export function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2
}

function polygonEdges(poly: readonly Point[]): Segment[] {
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length]
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
  })
}

function build(spec: HoleSpec): Hole {
  const filled = {
    dividers: [],
    blocks: [],
    sand: [],
    water: [],
    ramps: [],
    gates: [],
    route: [],
    ...spec,
  }
  return {
    ...filled,
    walls: [
      ...filled.floor.flatMap(polygonEdges),
      ...filled.dividers,
      ...filled.blocks.flatMap(rectEdges),
    ],
  }
}

/**
 * The nine holes, in playing order. Pars add up to 26, and the first three
 * (the quick round) to 8.
 */
export const HOLES: readonly Hole[] = [
  build({
    name: 'Straight Lane',
    par: 2,
    floor: [box(35, 10, 65, 90)],
    tee: p(50, 82),
    cup: p(50, 20),
  }),
  build({
    name: 'Dog-leg',
    par: 3,
    floor: [[p(10, 10), p(90, 10), p(90, 35), p(35, 35), p(35, 90), p(10, 90)]],
    // On the inside of the corridor to the cup, so cutting the corner costs.
    sand: [rect(50, 22, 60, 35)],
    tee: p(22, 80),
    cup: p(78, 22),
    route: [p(22, 22)],
  }),
  build({
    name: 'Water Crossing',
    par: 3,
    floor: [box(10, 10, 90, 90)],
    // Straight between tee and cup; the dry way round is the gap on the right.
    water: [rect(10, 42, 68, 58)],
    tee: p(25, 80),
    cup: p(25, 22),
    route: [p(78, 68), p(78, 34)],
  }),
  build({
    name: 'Sliding Gate',
    par: 2,
    floor: [box(30, 10, 70, 90)],
    dividers: [
      { x1: 30, y1: 50, x2: 42, y2: 50 },
      { x1: 58, y1: 50, x2: 70, y2: 50 },
    ],
    gates: [{ y: 50, h: 3, w: 12, from: 30, to: 58, period: 4 }],
    tee: p(50, 82),
    cup: p(50, 20),
  }),
  build({
    name: 'The Ramp',
    par: 3,
    floor: [box(25, 10, 75, 90)],
    ramps: [{ area: rect(25, 45, 75, 60), ax: 0, ay: 50 }],
    tee: p(50, 80),
    cup: p(50, 25),
  }),
  build({
    name: 'Bank Shot',
    par: 3,
    floor: [box(20, 10, 80, 90)],
    // Hides the cup from the tee; the way in is off the right-hand wall.
    blocks: [rect(20, 44, 60, 50)],
    tee: p(35, 82),
    cup: p(35, 22),
    route: [p(70, 47)],
  }),
  build({
    name: 'Sand Island',
    par: 3,
    floor: [box(10, 10, 90, 90)],
    // A ring of sand round the green, broken by two narrow grass paths: one
    // from below, one from the right.
    sand: [
      rect(28, 12, 72, 20),
      rect(28, 20, 38, 52),
      rect(38, 42, 46, 52),
      rect(54, 42, 72, 52),
      rect(62, 20, 72, 27),
      rect(62, 33, 72, 42),
    ],
    // Off to the left, so the straight line to the cup runs into the sand
    // beside the lower path: the way in is to line up below the path first.
    tee: p(22, 82),
    cup: p(50, 30),
    route: [p(50, 58)],
  }),
  build({
    name: 'Twin Gates',
    par: 3,
    floor: [box(30, 8, 70, 92)],
    dividers: [
      { x1: 30, y1: 64, x2: 42, y2: 64 },
      { x1: 58, y1: 64, x2: 70, y2: 64 },
      { x1: 30, y1: 36, x2: 42, y2: 36 },
      { x1: 58, y1: 36, x2: 70, y2: 36 },
    ],
    gates: [
      { y: 64, h: 3, w: 12, from: 30, to: 58, period: 3 },
      { y: 36, h: 3, w: 12, from: 30, to: 58, period: 5 },
    ],
    tee: p(50, 84),
    cup: p(50, 18),
  }),
  build({
    name: 'Last Orders',
    par: 4,
    floor: [box(10, 8, 90, 92)],
    ramps: [{ area: rect(38, 30, 62, 52), ax: 0, ay: 50 }],
    // Either side of the approach, so a ball that strays off the ramp's line
    // is lost.
    water: [rect(10, 28, 36, 56), rect(64, 28, 90, 56)],
    tee: p(22, 84),
    cup: p(50, 18),
    route: [p(50, 66)],
  }),
]

/** Which holes a round plays, as indices into `HOLES`. */
export type CourseChoice = 'full' | 'quick'

export function holesFor(choice: CourseChoice): number[] {
  return choice === 'full' ? HOLES.map((_, i) => i) : [0, 1, 2]
}

export function parOf(holes: readonly number[]): number {
  return holes.reduce((sum, h) => sum + HOLES[h].par, 0)
}
