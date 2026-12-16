import { at, board as grid, glyph, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Kakuro: a close-up of the top of the design doc's reference puzzle. The
 * across run of 8 is filled, 6 and 2, and its total gains a tick; then the
 * run of 19 below it, 1, 2, 7 and 9, does the same.
 */
const W = 120
const H = 64

/** The close-up, by row: `#` dark, `.` an empty white square, digits to fill. */
const LAYOUT = ['#####', '###62', '#1279', '#...#']

/** Clue totals as `[col, row, across, down]`; 0 where a half is empty. */
const CLUES: [number, number, number, number][] = [
  [3, 0, 0, 30],
  [4, 0, 0, 11],
  [1, 1, 0, 15],
  [2, 1, 8, 18],
  [0, 2, 19, 0],
  [0, 3, 24, 0],
]

export default function kakuro(): Scene {
  const b = grid(5, 4, 14, W, H)
  const corner = (c: number, r: number) => ({
    x: b.x + c * b.cell,
    y: b.y + r * b.cell,
  })
  /** A total in the upper-right (across) or lower-left (down) half. */
  const total = (
    c: number,
    r: number,
    value: number,
    half: 'across' | 'down',
  ): Sprite => ({
    kind: 'text',
    x: b.x + (c + (half === 'across' ? 0.7 : 0.3)) * b.cell,
    y: b.y + (r + (half === 'across' ? 0.32 : 0.74)) * b.cell,
    text: String(value),
    size: 4.6,
    role: 'bg',
  })

  const board: Sprite[] = []
  const sprites: Record<string, Sprite> = {}
  LAYOUT.forEach((row, r) => {
    ;[...row].forEach((ch, c) => {
      board.push({
        kind: 'rect',
        ...at(b, c, r),
        w: b.cell,
        h: b.cell,
        role: ch === '#' ? 'grid' : 'bg',
        outlined: true,
      })
    })
  })
  for (const [c, r, across, down] of CLUES) {
    board.push({
      kind: 'line',
      ...corner(c, r),
      w: b.cell,
      h: b.cell,
      role: 'muted',
    })
    // The two totals that get completed are sprites, so they can light up.
    if (across && across !== 8 && across !== 19) {
      board.push(total(c, r, across, 'across'))
    }
    if (down) board.push(total(c, r, down, 'down'))
  }
  sprites.t8 = total(2, 1, 8, 'across')
  sprites.t19 = total(0, 2, 19, 'across')

  const fills: [number, number][] = [
    [3, 1],
    [4, 1],
    [1, 2],
    [2, 2],
    [3, 2],
    [4, 2],
  ]
  fills.forEach(([c, r], i) => {
    sprites[`d${i}`] = { ...glyph(b, LAYOUT[r][c], c, r, 'o'), size: 9 }
  })

  // The tick alone marks a run that adds up, in the total's own colour, as in
  // the game: the win colour sinks into the clue squares of the dark palette.
  const done = (n: number): Patch => ({ text: `${n}✓` })
  const steps: Record<string, Patch>[] = [
    { d0: show },
    { d1: show, t8: done(8) },
    { d2: show },
    { d3: show },
    { d4: show },
    { d5: show, t19: done(19) },
  ]
  return { width: W, height: H, board, sprites, steps }
}
