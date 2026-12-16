import { show } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64

/** Twelve points a side, with the bar between the sixth and the seventh. */
const LEFT = 8
const COL = 8
const TOP = 4
const BOTTOM = 60
const POINT_LENGTH = 22
const R = 3.4

/** Centre of column `c` (0-11, left to right), skipping the bar. */
function colX(c: number): number {
  return LEFT + COL / 2 + (c < 6 ? c : c + 1) * COL
}

/** Where the `k`th checker of a stack stands, in the top or bottom row. */
function spot(c: number, bottom: boolean, k = 0): { x: number; y: number } {
  return {
    x: colX(c),
    y: bottom ? BOTTOM - R - 0.6 - k * 2 * R : TOP + R + 0.6 + k * 2 * R,
  }
}

const BAR_X = LEFT + 6 * COL + COL / 2

function checker(
  c: number,
  bottom: boolean,
  k: number,
  role: Sprite['role'],
): Sprite {
  return { kind: 'circle', ...spot(c, bottom, k), r: R, role }
}

/**
 * Backgammon: Light rolls 6-1, runs a checker six points to hit Dark's lone
 * checker -- which goes to the bar -- and makes a point with the 1. Dark then
 * rolls 2-4 and brings its checker back in with the 2. The hit is the game's signature
 * swing, and the bar is what makes it one.
 */
export default function backgammon(): Scene {
  const triangles: Sprite[] = []
  for (let c = 0; c < 12; c++) {
    const x = colX(c)
    const role = c % 2 ? 'muted' : 'grid'
    for (const bottom of [false, true]) {
      const base = bottom ? BOTTOM : TOP
      const tip = bottom ? BOTTOM - POINT_LENGTH : TOP + POINT_LENGTH
      for (const side of [-1, 1]) {
        triangles.push({
          kind: 'line',
          x: x + side * (COL / 2 - 0.5),
          y: base,
          w: -side * (COL / 2 - 0.5),
          h: tip - base,
          role,
        })
      }
    }
  }

  const frame: Sprite[] = [
    {
      kind: 'rect',
      x: W / 2,
      y: H / 2,
      w: 13 * COL + 4,
      h: BOTTOM - TOP + 2,
      role: 'grid',
      stroke: true,
    },
    // The bar.
    {
      kind: 'rect',
      x: BAR_X,
      y: H / 2,
      w: COL - 2,
      h: BOTTOM - TOP,
      role: 'muted',
    },
  ]

  return {
    width: W,
    height: H,
    board: [...frame, ...triangles],
    sprites: {
      // Light (bottom side) home board, and the two checkers that move.
      h1: checker(11, true, 0, 'o'),
      h2: checker(11, true, 1, 'o'),
      h3: checker(9, true, 0, 'o'),
      h4: checker(9, true, 1, 'o'),
      runner: checker(1, true, 0, 'o'),
      maker: checker(6, true, 0, 'o'),
      // Dark's lone checker, the target, and Dark's own stacks up top.
      blot: checker(7, true, 0, 'x'),
      d1: checker(11, false, 0, 'x'),
      d2: checker(11, false, 1, 'x'),
      d3: checker(7, false, 0, 'x'),
      d4: checker(7, false, 1, 'x'),
      dice: {
        kind: 'text',
        x: 28,
        y: H / 2,
        text: '6 1',
        size: 8,
        role: 'text',
        hidden: true,
      },
    },
    steps: [
      { dice: show },
      // The 6 runs a back checker onto the blot: a hit.
      { runner: spot(7, true, 0), blot: { role: 'win' } },
      { blot: { x: BAR_X, y: H / 2, role: 'x' } },
      // The 1 covers it, making the point.
      { maker: spot(7, true, 1) },
      { dice: { text: '2 4', x: 92 } },
      // Dark comes back in from the bar with the 2, onto Light's open 2
      // point. (A 3 or a 5 could not enter: Light holds both of those points.)
      { blot: spot(10, true, 0) },
    ],
  }
}
