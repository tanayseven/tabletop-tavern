import { at, board, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Fifteen Puzzle: five slides from home, the tiles slide back one at a time,
 * the count ticks up, and the last tile lands -- "Solved". Each tile is a face
 * (a rect) and its number (a text), and the two always move together.
 */
const W = 120
const H = 64

/**
 * The space's path away from home, as (col, row) cells. Running it forwards
 * builds the starting position; the scene plays it backwards to solve.
 */
const WALK: [number, number][] = [
  [2, 3],
  [2, 2],
  [2, 1],
  [1, 1],
  [1, 2],
]

export default function fifteenPuzzle(): Scene {
  const b = board(4, 4, 13, W, H)

  // Where each tile sits, keyed by number, starting solved.
  const place: Record<number, [number, number]> = {}
  for (let n = 1; n <= 15; n++) {
    place[n] = [(n - 1) % 4, Math.floor((n - 1) / 4)]
  }
  const tileAt = (c: number, r: number) => {
    for (let n = 1; n <= 15; n++) {
      if (place[n][0] === c && place[n][1] === r) return n
    }
    throw new Error(`no tile at ${c}, ${r}`)
  }

  // Scramble: each step of the walk pulls the tile there into the space.
  let space: [number, number] = [3, 3]
  const undo: [number, [number, number]][] = []
  for (const cell of WALK) {
    const n = tileAt(...cell)
    place[n] = space
    undo.unshift([n, cell])
    space = cell
  }

  const sprites: Record<string, Sprite> = {
    moves: { kind: 'text', x: 16, y: 32, text: '0', size: 9, role: 'text' },
    solved: {
      kind: 'text',
      x: 104,
      y: 32,
      text: 'Solved',
      size: 5.5,
      role: 'win',
      hidden: true,
    },
  }
  for (let n = 1; n <= 15; n++) {
    const centre = at(b, ...place[n])
    sprites[`t${n}`] = {
      kind: 'rect',
      ...centre,
      w: b.cell - 1.5,
      h: b.cell - 1.5,
      r: 1.5,
      role: 'bg',
      outlined: true,
    }
    sprites[`n${n}`] = {
      kind: 'text',
      ...centre,
      text: String(n),
      size: 6,
      role: 'text',
    }
  }

  // Slide each tile back home, face and number together.
  const steps: Record<string, Patch>[] = undo.map(([n, home], i) => {
    const to = at(b, ...home)
    return { [`t${n}`]: to, [`n${n}`]: to, moves: { text: String(i + 1) } }
  })
  // Solved: every number takes the home colour, and the caption says so.
  const finish: Record<string, Patch> = {
    solved: show,
    moves: { role: 'win' },
  }
  for (let n = 1; n <= 15; n++) finish[`n${n}`] = { role: 'win' }
  steps.push(finish)

  return {
    width: W,
    height: H,
    // The frame the tiles sit in, and the sunken space they slide through.
    board: [
      {
        kind: 'rect',
        x: W / 2,
        y: H / 2,
        w: b.cell * 4 + 2,
        h: b.cell * 4 + 2,
        r: 2,
        role: 'grid',
      },
      {
        kind: 'rect',
        x: W / 2,
        y: H / 2,
        w: b.cell * 4,
        h: b.cell * 4,
        role: 'muted',
      },
    ],
    sprites,
    steps,
  }
}
