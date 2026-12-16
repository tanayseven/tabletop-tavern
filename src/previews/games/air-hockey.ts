import { show } from '../kit'
import type { Scene, Sprite } from '../scene'

/**
 * Air Hockey: the table on its side to suit the card, goals left and right.
 * Mallet 1 strikes the puck into the top rail, the bank carries it past
 * mallet 2 as it lunges the wrong way, and the goal mouth lights up.
 */
const W = 120
const H = 64
/** The table: 96 x 52, centred. */
const LEFT = 12
const RIGHT = 108
const TOP = 6
const BOTTOM = 58
const MID_X = W / 2
const MID_Y = H / 2
/** Half the goal mouth's height. */
const MOUTH = 10

export default function airHockey(): Scene {
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: MID_X,
      y: MID_Y,
      w: RIGHT - LEFT,
      h: BOTTOM - TOP,
      r: 3,
      role: 'grid',
      stroke: true,
    },
    { kind: 'line', x: MID_X, y: TOP, w: 0, h: BOTTOM - TOP, role: 'muted' },
    { kind: 'circle', x: MID_X, y: MID_Y, r: 7, role: 'muted', stroke: true },
    // The goal mouths, cut into each end rail.
    { kind: 'rect', x: LEFT, y: MID_Y, w: 2.5, h: 2 * MOUTH, role: 'muted' },
    { kind: 'rect', x: RIGHT, y: MID_Y, w: 2.5, h: 2 * MOUTH, role: 'muted' },
  ]

  const sprites: Record<string, Sprite> = {
    lit: {
      kind: 'rect',
      x: RIGHT,
      y: MID_Y,
      w: 2.5,
      h: 2 * MOUTH,
      role: 'win',
      hidden: true,
    },
    m1: { kind: 'circle', x: 24, y: 40, r: 5, role: 'x' },
    m2: { kind: 'circle', x: 96, y: 30, r: 5, role: 'o' },
    puck: { kind: 'circle', x: 34, y: 38, r: 3, role: 'text' },
    goal: {
      kind: 'text',
      x: 84,
      y: 50,
      text: 'Goal!',
      size: 8,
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
      // Mallet 1 winds up and strikes towards the top rail.
      { m1: { x: 30, y: 39 }, puck: { x: 52, y: 22 } },
      // Off the rail; mallet 2 reads the straight line and steps up.
      { m1: { x: 26, y: 40 }, puck: { x: 70, y: 9 }, m2: { y: 24 } },
      { puck: { x: 86, y: 22 }, m2: { x: 94, y: 20 } },
      // The bank runs under it and into the mouth.
      { puck: { x: 102, y: 33 }, m2: { y: 18 } },
      { puck: { x: 111, y: 34 }, lit: show },
      { goal: show },
    ],
  }
}
