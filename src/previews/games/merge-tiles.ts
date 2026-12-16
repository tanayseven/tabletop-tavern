import { allLines, at, board, hide, moveTo, show, type Board } from '../kit'
import type { Role, Scene, Sprite } from '../scene'

/**
 * Merge Tiles: everything slides left and the pairs merge, a new 2 drops in,
 * then everything slides up and the two 8s that just met make a 16.
 */
const W = 120
const H = 64

function tile(
  b: Board,
  text: string,
  col: number,
  row: number,
  hidden = false,
  role: Role = 'text',
): Sprite {
  return {
    kind: 'text',
    ...at(b, col, row),
    text,
    size: b.cell * 0.55,
    role,
    hidden,
  }
}

export default function mergeTiles(): Scene {
  const b = board(4, 4, 13, W, H)
  const sprites: Record<string, Sprite> = {
    a: tile(b, '2', 1, 0),
    a2: tile(b, '2', 3, 0),
    c: tile(b, '4', 0, 1),
    c2: tile(b, '4', 2, 1),
    e: tile(b, '8', 3, 2),
    n0: tile(b, '2', 3, 3, true),
    n1: tile(b, '2', 1, 3, true),
    score: {
      kind: 'text',
      x: 104,
      y: H / 2,
      text: '0',
      size: 9,
      role: 'muted',
    },
  }
  return {
    width: W,
    height: H,
    board: allLines(b),
    sprites,
    steps: [
      // Slide left: each row closes up against the edge.
      {
        a: moveTo(b, 0, 0),
        a2: moveTo(b, 0, 0),
        c2: moveTo(b, 0, 1),
        e: moveTo(b, 0, 2),
      },
      // The pairs merge, and a new 2 appears.
      {
        a: { text: '4', role: 'win' },
        a2: hide,
        c: { text: '8', role: 'win' },
        c2: hide,
        n0: show,
        score: { text: '12' },
      },
      // Slide up: the 8s in the left column meet.
      {
        a: { role: 'text' },
        c: { role: 'text' },
        e: moveTo(b, 0, 1),
        n0: moveTo(b, 3, 0),
      },
      {
        c: { text: '16', role: 'win' },
        e: hide,
        n1: show,
        score: { text: '28' },
      },
    ],
  }
}
