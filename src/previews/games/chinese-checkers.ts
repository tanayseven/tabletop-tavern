import type { Scene, Sprite } from '../scene'

/**
 * Chinese Checkers: a few opening moves build a ladder up the left edge of the
 * bottom point, then the peg at the very tip climbs it in one turn -- three
 * hops, six rows, the long chain the whole game is about.
 *
 * The star is laid out here from its own axial coordinates rather than from
 * the game's rules module, so the menu never loads the game's chunk.
 */
const W = 120
const H = 64
const ROW = 3.5
const HOLE = ROW / (Math.sqrt(3) / 2)

/** Centre of the hole at axial (q, r); r runs -8 (top tip) to 8. */
function hole(q: number, r: number): { x: number; y: number } {
  return { x: W / 2 + (q + r / 2) * HOLE, y: H / 2 + r * ROW }
}

function holes(): Sprite[] {
  const out: Sprite[] = []
  for (let r = -8; r <= 8; r++) {
    for (let q = -8; q <= 8; q++) {
      const s = -q - r
      const up = q >= -4 && r >= -4 && s >= -4
      const down = q <= 4 && r <= 4 && s <= 4
      if (up || down) {
        out.push({ kind: 'circle', ...hole(q, r), r: 0.6, role: 'muted' })
      }
    }
  }
  return out
}

/** Every hole of a home point: the rows beyond the hexagon, one side. */
function point(
  rows: number[],
  qs: (r: number) => number[],
): [number, number][] {
  return rows.flatMap((r) => qs(r).map((q) => [q, r] as [number, number]))
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

export default function chineseCheckers(): Scene {
  const sprites: Record<string, Sprite> = {}
  // Bottom point: row r holds q from -4 to 4 - r. Top point mirrors it.
  for (const [q, r] of point([5, 6, 7, 8], (r) => range(-4, 4 - r))) {
    sprites[`b${q}_${r}`] = { kind: 'circle', ...hole(q, r), r: 1.5, role: 'x' }
  }
  for (const [q, r] of point([-5, -6, -7, -8], (r) => range(-4 - r, 4))) {
    sprites[`t${q}_${r}`] = {
      kind: 'circle',
      ...hole(q, r),
      r: 1.2,
      role: 'o',
      stroke: true,
    }
  }

  return {
    width: W,
    height: H,
    board: holes(),
    sprites,
    steps: [
      { 'b-3_5': hole(-2, 4) },
      { 't4_-5': hole(4, -4) },
      { 'b-4_6': hole(-4, 4) }, // a first jump, and the bottom rung
      { 't4_-5': hole(4, -3) },
      { 'b-4_6': hole(-4, 3) },
      { 't3_-5': hole(2, -4) },
      // The tip peg climbs the ladder: three jumps in one turn.
      { 'b-4_8': { ...hole(-4, 6), role: 'win' } },
      { 'b-4_8': hole(-4, 4) },
      { 'b-4_8': { ...hole(-4, 2), role: 'x' } },
    ],
  }
}
