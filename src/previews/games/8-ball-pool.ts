import { hide, show } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64
/** The felt, lying on its side to suit the card, twice as long as it is wide. */
const LONG = 100
const SHORT = 50
const LEFT = (W - LONG) / 2
const TOP = (H - SHORT) / 2
const POCKET = 3
const BALL = 2.2

/**
 * 8-Ball Pool: the aim line shows, the cue ball rolls into a solid lined up
 * with the far corner pocket, and the solid drops -- the shot the game is
 * made of. Solids are full discs, the stripe an open ring, the 8 a disc of
 * its own, and the cue ball plain.
 */
export default function eightBallPool(): Scene {
  const right = LEFT + LONG
  const bottom = TOP + SHORT
  const pockets: [number, number][] = [
    [LEFT, TOP],
    [LEFT + LONG / 2, TOP],
    [right, TOP],
    [LEFT, bottom],
    [LEFT + LONG / 2, bottom],
    [right, bottom],
  ]
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: W / 2,
      y: H / 2,
      w: LONG,
      h: SHORT,
      role: 'o',
    },
    {
      kind: 'rect',
      x: W / 2,
      y: H / 2,
      w: LONG,
      h: SHORT,
      role: 'grid',
      stroke: true,
    },
    // The head string, a quarter of the length from the head cushion.
    {
      kind: 'line',
      x: LEFT + LONG / 4,
      y: TOP,
      w: 0,
      h: SHORT,
      role: 'muted',
    },
    ...pockets.map(([x, y]): Sprite => ({
      kind: 'circle',
      x,
      y,
      r: POCKET,
      role: 'grid',
    })),
  ]

  // The shot: cue ball, target and the top-right pocket on one line.
  const [px, py] = pockets[2]
  const cx = LEFT + 30
  const cy = TOP + 38
  const along = (t: number) => ({
    x: cx + (px - cx) * t,
    y: cy + (py - cy) * t,
  })
  const target = along(0.7)
  const contact = along(0.62)

  const ball = (x: number, y: number, role: Sprite['role']): Sprite => ({
    kind: 'circle',
    x,
    y,
    r: BALL,
    role,
  })

  return {
    width: W,
    height: H,
    board,
    sprites: {
      s1: ball(LEFT + 78, TOP + 30, 'x'),
      eight: ball(LEFT + 82, TOP + 22, 'text'),
      st1: { ...ball(LEFT + 86, TOP + 32, 'win'), stroke: true },
      st2: { ...ball(LEFT + 70, TOP + 40, 'win'), stroke: true },
      target: ball(target.x, target.y, 'x'),
      cue: { ...ball(cx, cy, 'bg'), outlined: true },
      aim: {
        kind: 'line',
        x: cx,
        y: cy,
        w: (contact.x - cx) * 0.9,
        h: (contact.y - cy) * 0.9,
        role: 'bg',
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
      { aim: hide, cue: along(0.4) },
      { cue: contact },
      { target: along(0.86), cue: along(0.6) },
      { target: { x: px, y: py }, cue: along(0.58) },
      { target: hide, sunk: show },
    ],
  }
}
