import { hide, show } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64

/** Where the ball starts, and the cup it ends in. */
const TEE = { x: 20, y: 46 }
const CUP = { x: 100, y: 46 }

/**
 * Mini Golf: a bank shot. The cup hides behind a block, so the ball is aimed
 * up at the top rail, rebounds off it over the block, and runs down into the
 * cup -- a hole in one.
 */
export default function miniGolf(): Scene {
  const board: Sprite[] = [
    // The lane's rails.
    {
      kind: 'rect',
      x: W / 2,
      y: H / 2,
      w: 108,
      h: 52,
      role: 'grid',
      stroke: true,
    },
    // The block standing between tee and cup.
    { kind: 'rect', x: 60, y: 45, w: 6, h: 26, role: 'grid' },
    { kind: 'circle', x: CUP.x, y: CUP.y, r: 2.6, role: 'grid' },
    { kind: 'line', x: CUP.x, y: CUP.y, w: 0, h: -12, role: 'text' },
    { kind: 'rect', x: CUP.x + 3, y: CUP.y - 10, w: 6, h: 4, role: 'x' },
  ]
  const sprites: Record<string, Sprite> = {
    aim: { kind: 'line', x: TEE.x, y: TEE.y, w: 6, h: -5.4, role: 'win' },
    ball: {
      kind: 'circle',
      x: TEE.x,
      y: TEE.y,
      r: 1.8,
      role: 'bg',
      outlined: true,
    },
    ace: {
      kind: 'text',
      x: 88,
      y: 54,
      text: 'Hole in one!',
      size: 6,
      role: 'win',
      hidden: true,
    },
  }
  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      // Drawn back for more strength, then struck.
      { aim: { w: 12, h: -10.8 } },
      { aim: hide, ball: { x: 40, y: 28 } },
      // Off the top rail at the mirrored angle.
      { ball: { x: 60, y: 9 } },
      { ball: { x: 80, y: 27 } },
      { ball: { x: 95, y: 41 } },
      { ball: { x: CUP.x, y: CUP.y } },
      { ball: hide, ace: show },
    ],
  }
}
