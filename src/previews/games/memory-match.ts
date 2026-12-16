import { at, board, hide, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Memory Match: a 4x4 grid of face-down cards. A Star and a Moon are turned
 * and miss; then the other Star turns up, the first Star is remembered, and
 * the pair is claimed.
 */
export default function memoryMatch(): Scene {
  const b = board(4, 4, 14, W, H)
  const card = (c: number, r: number): Sprite => ({
    kind: 'rect',
    ...at(b, c, r),
    w: b.cell - 2,
    h: b.cell - 2,
    r: 1.5,
    role: 'muted',
    outlined: true,
  })

  const backs: Sprite[] = []
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) backs.push(card(c, r))
  }

  // A face is a pale card over the back, with its symbol on top.
  const face = (c: number, r: number): Sprite => ({
    ...card(c, r),
    role: 'bg',
    hidden: true,
  })
  const symbol = (text: string, c: number, r: number): Sprite => ({
    kind: 'text',
    ...at(b, c, r),
    text,
    size: b.cell * 0.65,
    role: 'text',
    hidden: true,
  })

  const sprites: Record<string, Sprite> = {
    f1: face(0, 0),
    s1: symbol('★', 0, 0),
    f2: face(2, 1),
    s2: symbol('☾', 2, 1),
    f3: face(1, 2),
    s3: symbol('★', 1, 2),
  }

  const claimed: Patch = { role: 'x' }

  return {
    width: W,
    height: H,
    board: backs,
    sprites,
    steps: [
      { f1: show, s1: show },
      { f2: show, s2: show },
      // A miss: both turn back.
      { f1: hide, s1: hide, f2: hide, s2: hide },
      { f3: show, s3: show },
      // Remembered: the first Star again, and the pair is claimed.
      { f1: show, s1: show },
      { s1: claimed, s3: claimed },
    ],
  }
}
