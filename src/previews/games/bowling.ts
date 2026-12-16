import { hide, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Bowling: the lane turned on its side, bowler at the left. The ball rolls
 * into the pocket and the pins go down in waves, front to back, for a strike.
 */
const W = 120
const H = 64
const MID = 34
const LANE_LEFT = 8
const LANE_RIGHT = 112
const LANE_HALF = 11
/** The head pin; each row behind it is one step further right. */
const HEAD_X = 84
const ROW_DX = 5.5
const PIN_DY = 5.5

/** Pins by number, as [row, place in row]: 1 at the head, 7 to 10 at the back. */
const PINS: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [2, 0],
  [2, 1],
  [2, 2],
  [3, 0],
  [3, 1],
  [3, 2],
  [3, 3],
]

function pinAt([row, place]: [number, number]) {
  return { x: HEAD_X + row * ROW_DX, y: MID + (place - row / 2) * PIN_DY }
}

/** Knocks the named pins over: they dim and slide back and outwards. */
function knock(...ids: number[]): Record<string, Patch> {
  const patch: Record<string, Patch> = {}
  for (const id of ids) {
    const { x, y } = pinAt(PINS[id - 1])
    const spread = Math.sign(y - MID) * 2
    patch[`p${id}`] = { role: 'muted', x: x + 3, y: y + spread }
  }
  return patch
}

export default function bowling(): Scene {
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: (LANE_LEFT + LANE_RIGHT) / 2,
      y: MID,
      w: LANE_RIGHT - LANE_LEFT,
      h: 2 * LANE_HALF,
      role: 'grid',
      stroke: true,
    },
    // The foul line.
    {
      kind: 'line',
      x: LANE_LEFT + 10,
      y: MID - LANE_HALF,
      w: 0,
      h: 2 * LANE_HALF,
      role: 'muted',
    },
  ]
  const sprites: Record<string, Sprite> = {
    ball: { kind: 'circle', x: LANE_LEFT + 6, y: MID + 3, r: 3.2, role: 'o' },
    word: {
      kind: 'text',
      x: W / 2,
      y: 12,
      text: 'Strike!',
      size: 9,
      role: 'win',
      hidden: true,
    },
  }
  PINS.forEach((spot, i) => {
    sprites[`p${i + 1}`] = {
      kind: 'circle',
      ...pinAt(spot),
      r: 1.7,
      role: 'text',
    }
  })
  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      { ball: { x: 36, y: MID + 2.5 } },
      { ball: { x: 60, y: MID + 2 } },
      // Into the pocket between the 1 and the 3.
      { ball: { x: 82, y: MID + 1.5 }, ...knock(1) },
      { ball: { x: 94, y: MID + 1 }, ...knock(2, 3, 5) },
      { ball: { x: 106, y: MID + 1 }, ...knock(4, 6, 8, 9) },
      { ball: hide, ...knock(7, 10) },
      {
        word: show,
        ...Object.fromEntries(PINS.map((_, i) => [`p${i + 1}`, hide])),
      },
    ],
  }
}
