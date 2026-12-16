import { at, board, disc, hide, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Go: Black closes in on a two-stone White chain, liberty by liberty, while
 * White plays elsewhere -- then fills the last liberty and the chain comes off
 * the board. Black stones are solid and White stones outlined, as in the game.
 */
export default function go(): Scene {
  // Seven lines each way, crossing at the cell centres, so stones sit on the
  // crossings rather than in squares.
  const b = board(7, 7, 8, W, H)

  const lines: Sprite[] = []
  for (let k = 0; k < 7; k++) {
    const row = at(b, 0, k)
    const col = at(b, k, 0)
    lines.push({ kind: 'line', ...row, w: 6 * b.cell, h: 0, role: 'grid' })
    lines.push({ kind: 'line', ...col, w: 0, h: 6 * b.cell, role: 'grid' })
  }
  for (const [c, r] of [
    [1, 1],
    [5, 1],
    [1, 5],
    [5, 5],
    [3, 3],
  ]) {
    lines.push({ kind: 'circle', ...at(b, c, r), r: 0.9, role: 'grid' })
  }

  const black = (c: number, r: number, hidden = true): Sprite =>
    disc(b, c, r, 'text', hidden)

  // A board-coloured disc under a ring, so the lines don't show through.
  const white = (
    id: string,
    c: number,
    r: number,
    hidden = true,
  ): Record<string, Sprite> => ({
    [id]: disc(b, c, r, 'bg', hidden),
    [`${id}ring`]: { ...disc(b, c, r, 'text', hidden), stroke: true },
  })
  const both = (id: string, patch: Patch): Record<string, Patch> => ({
    [id]: patch,
    [`${id}ring`]: patch,
  })

  return {
    width: W,
    height: H,
    board: lines,
    sprites: {
      ...white('w1', 3, 3, false),
      ...white('w2', 4, 3, false),
      b1: black(2, 3, false),
      b2: black(3, 2, false),
      b3: black(4, 2),
      ...white('w3', 1, 5),
      b4: black(3, 4),
      ...white('w4', 5, 1),
      b5: black(4, 4),
      b6: black(5, 3),
    },
    steps: [
      { b3: show },
      both('w3', show),
      { b4: show },
      both('w4', show),
      { b5: show }, // one liberty left
      { b6: show }, // and it is filled
      { ...both('w1', hide), ...both('w2', hide) },
    ],
  }
}
