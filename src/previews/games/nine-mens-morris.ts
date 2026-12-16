import { at, board, disc, hide, moveTo, show } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Nine Men's Morris: Light slides into a mill on the top row and takes a Dark
 * piece, then steps out of the mill and back in to take another -- the move
 * the whole moving phase turns on. Light pieces are hollow rings and Dark
 * pieces solid discs, as on the real board.
 */
export default function nineMensMorris(): Scene {
  const b = board(7, 7, 8, W, H)

  // The three squares and the four lines joining their side middles.
  const lines: Sprite[] = [0, 1, 2].map((k) => ({
    kind: 'rect',
    ...at(b, 3, 3),
    w: (6 - 2 * k) * b.cell,
    h: (6 - 2 * k) * b.cell,
    role: 'grid',
    stroke: true,
  }))
  const joins: [number, number, number, number][] = [
    [3, 0, 0, 2],
    [3, 4, 0, 2],
    [0, 3, 2, 0],
    [4, 3, 2, 0],
  ]
  for (const [c, r, dc, dr] of joins) {
    lines.push({
      kind: 'line',
      ...at(b, c, r),
      w: dc * b.cell,
      h: dr * b.cell,
      role: 'grid',
    })
  }

  const ring = (c: number, r: number): Sprite => ({
    ...disc(b, c, r, 'o', false),
    stroke: true,
  })
  const from = at(b, 0, 0)
  const to = at(b, 6, 0)

  return {
    width: W,
    height: H,
    board: lines,
    sprites: {
      a7: ring(0, 0),
      d7: ring(3, 0),
      g4: ring(6, 3),
      c3: ring(2, 4),
      d6: disc(b, 3, 1, 'x', false),
      b6: disc(b, 1, 1, 'x', false),
      f4: disc(b, 5, 3, 'x', false),
      d1: disc(b, 3, 6, 'x', false),
      mill: {
        kind: 'line',
        ...from,
        w: to.x - from.x,
        h: to.y - from.y,
        role: 'win',
        hidden: true,
      },
    },
    steps: [
      { g4: moveTo(b, 6, 0) }, // g4 up to g7 closes the top row
      { mill: show, d6: { role: 'win' } },
      { d6: hide },
      { b6: moveTo(b, 1, 3) }, // Dark b6 to b4
      { g4: moveTo(b, 6, 3), mill: hide }, // out of the mill...
      { d1: moveTo(b, 6, 6) }, // Dark d1 to g1
      { g4: moveTo(b, 6, 0), mill: show }, // ...and back in: a mill again
      { b6: { role: 'win' } },
      { b6: hide },
    ],
  }
}
