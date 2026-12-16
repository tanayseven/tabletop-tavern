import { allLines, at, board, disc, moveTo, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Reversi: Dark plays c4 and flips three lines at once -- east, south and the
 * diagonal -- then Light answers on d6 and turns three discs straight back.
 * As on the real board, Dark discs are solid and Light discs are rings, so
 * a flip is the ring filling in or hollowing out.
 */
export default function reversi(): Scene {
  const b = board(8, 8, 7, W, H)

  const solid: Patch = { stroke: false }
  const ring: Patch = { stroke: true }
  const dark = (c: number, r: number, hidden = false): Sprite =>
    disc(b, c, r, 'text', hidden)
  const light = (c: number, r: number, hidden = false): Sprite => ({
    ...dark(c, r, hidden),
    stroke: true,
  })

  return {
    width: W,
    height: H,
    board: allLines(b),
    sprites: {
      // Columns a-h left to right, rows 1-8 top to bottom, as in the game.
      f4: dark(5, 3),
      e5: dark(4, 4),
      e6: dark(4, 5),
      c7: dark(2, 6),
      d3: light(3, 2),
      d4: light(3, 3),
      e4: light(4, 3),
      c5: light(2, 4),
      d5: light(3, 4),
      f5: light(5, 4),
      c6: light(2, 5),
      f6: light(5, 5),
      c4: dark(2, 3, true),
      d6: light(3, 5, true),
      last: {
        kind: 'rect',
        ...at(b, 2, 3),
        w: b.cell,
        h: b.cell,
        role: 'win',
        stroke: true,
        hidden: true,
      },
    },
    steps: [
      { c4: show, last: show },
      { d4: solid, e4: solid }, // east, closed by f4
      { c5: solid, c6: solid }, // south, closed by c7
      { d5: solid }, // the diagonal, closed by e6
      { d6: show, last: moveTo(b, 3, 5) },
      { e6: ring, d5: ring, d4: ring }, // east to f6 and north to d3
    ],
  }
}
