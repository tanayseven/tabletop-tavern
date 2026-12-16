import { board, glyph, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Dots and Boxes: O has just opened the top row, and X takes the whole chain
 * box by box -- each line completing a box and earning the next -- then has to
 * draw once more in the bottom row. The newest line is highlighted, as in the
 * game.
 */
export default function dotsAndBoxes(): Scene {
  const b = board(4, 2, 18, W, H)
  const dot = (c: number, r: number) => ({
    x: b.x + c * b.cell,
    y: b.y + r * b.cell,
  })
  const across = (c: number, r: number, hidden = false): Sprite => ({
    kind: 'line',
    ...dot(c, r),
    w: b.cell,
    h: 0,
    role: 'grid',
    hidden,
  })
  const down = (c: number, r: number, hidden = false): Sprite => ({
    kind: 'line',
    ...dot(c, r),
    w: 0,
    h: b.cell,
    role: 'grid',
    hidden,
  })

  // The top row is a four-box chain, opened at its left end. The bottom row
  // has a few lines but no box with three sides.
  const drawn: Sprite[] = [
    ...[0, 1, 2, 3].flatMap((c) => [across(c, 0), across(c, 1)]),
    down(0, 0),
    across(0, 2),
    across(2, 2),
    down(4, 1),
    down(2, 1),
  ]
  const dots: Sprite[] = []
  for (let r = 0; r <= 2; r++) {
    for (let c = 0; c <= 4; c++) {
      dots.push({ kind: 'circle', ...dot(c, r), r: 1.6, role: 'text' })
    }
  }

  const sprites: Record<string, Sprite> = {}
  for (let c = 1; c <= 4; c++) {
    sprites[`l${c}`] = down(c, 0, true)
    sprites[`x${c}`] = glyph(b, 'X', c - 1, 0, 'x')
  }
  sprites.extra = across(1, 2, true)

  const last: Patch = { hidden: false, role: 'win' }
  const settled: Patch = { role: 'grid' }

  return {
    width: W,
    height: H,
    board: [...drawn, ...dots],
    sprites,
    steps: [
      { l1: last, x1: show },
      { l1: settled, l2: last, x2: show },
      { l2: settled, l3: last, x3: show },
      { l3: settled, l4: last, x4: show },
      // The chain is X's, and its extra line has to go somewhere.
      { l4: settled, extra: last },
    ],
  }
}
