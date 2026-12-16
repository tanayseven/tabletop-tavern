import { hide, show } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64
/** The square board, centred, and the corner pockets just inside it. */
const SIDE = 58
const LEFT = (W - SIDE) / 2
const TOP = (H - SIDE) / 2
const INSET = 3.5
const POCKET = 3
const COIN = 2.2
const STRIKER = 2.9
const BASE_Y = TOP + SIDE - 10

/**
 * Carrom: the striker sits on the bottom baseline, aims at a white coin lined
 * up with the top-left pocket, and sinks it -- the shot the whole game is
 * made of. White coins are open rings, black ones solid discs, the queen a
 * disc of its own colour, and the striker is larger than the rest.
 */
export default function carrom(): Scene {
  const cx = W / 2
  const cy = H / 2
  const pockets: [number, number][] = [
    [LEFT + INSET, TOP + INSET],
    [LEFT + SIDE - INSET, TOP + INSET],
    [LEFT + INSET, TOP + SIDE - INSET],
    [LEFT + SIDE - INSET, TOP + SIDE - INSET],
  ]
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: cx,
      y: cy,
      w: SIDE,
      h: SIDE,
      role: 'grid',
      stroke: true,
    },
    { kind: 'circle', x: cx, y: cy, r: 8, role: 'muted', stroke: true },
    ...[TOP + 10, BASE_Y].map((y): Sprite => ({
      kind: 'line',
      x: LEFT + 14,
      y,
      w: SIDE - 28,
      h: 0,
      role: 'muted',
    })),
    ...pockets.map(([x, y]): Sprite => ({
      kind: 'circle',
      x,
      y,
      r: POCKET,
      role: 'grid',
    })),
  ]

  // The shot: striker, coin and pocket on one line.
  const [px, py] = pockets[0]
  const sx = cx - 6
  const along = (t: number) => ({
    x: sx + (px - sx) * t,
    y: BASE_Y + (py - BASE_Y) * t,
  })
  const target = along(0.55)
  const contact = along(0.45)

  const white = (x: number, y: number): Sprite => ({
    kind: 'circle',
    x,
    y,
    r: COIN,
    role: 'text',
    stroke: true,
  })
  const black = (x: number, y: number): Sprite => ({
    kind: 'circle',
    x,
    y,
    r: COIN,
    role: 'grid',
  })

  return {
    width: W,
    height: H,
    board,
    sprites: {
      queen: { kind: 'circle', x: cx, y: cy, r: COIN, role: 'x' },
      w1: white(cx, cy - 4.6),
      w2: white(cx + 4, cy + 2.3),
      w3: white(cx - 4, cy + 2.3),
      b1: black(cx, cy + 4.6),
      b2: black(cx + 4, cy - 2.3),
      b3: black(cx - 4, cy - 2.3),
      b4: black(cx + 16, cy + 12),
      target: white(target.x, target.y),
      striker: { kind: 'circle', x: sx, y: BASE_Y, r: STRIKER, role: 'o' },
      aim: {
        kind: 'line',
        x: sx,
        y: BASE_Y,
        w: (contact.x - sx) * 0.9,
        h: (contact.y - BASE_Y) * 0.9,
        role: 'win',
        hidden: true,
      },
      sunk: {
        kind: 'circle',
        x: px,
        y: py,
        r: POCKET + 1.5,
        role: 'win',
        stroke: true,
        hidden: true,
      },
    },
    steps: [
      { aim: show },
      { aim: hide, striker: contact },
      { target: along(0.8), striker: along(0.4) },
      { target: { x: px, y: py }, striker: along(0.33) },
      { target: hide, sunk: show },
      { striker: { x: cx + 6, y: BASE_Y } },
    ],
  }
}
