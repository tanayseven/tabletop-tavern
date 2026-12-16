import type { Patch, Scene, Sprite } from '../scene'

/**
 * Four free cells and four foundations above eight face-up columns. A card is
 * parked in a free cell, which uncovers an Ace; the hearts then climb their
 * foundation, and a red 7 goes on a black 8 in between. Each card is a face
 * (a rect) and its index (a text), and the two always move together.
 */
const W = 120
const H = 64

const CW = 12
const CH = 16
const TOP_Y = 10
const COL_Y = 30
const FAN = 3.5

const colX = (i: number) => 9 + i * 14.5
const depthY = (depth: number) => COL_Y + depth * FAN

function face(x: number, y: number): Sprite {
  return {
    kind: 'rect',
    x,
    y,
    w: CW,
    h: CH,
    r: 1.5,
    role: 'bg',
    outlined: true,
  }
}

function index(x: number, y: number, text: string, red: boolean): Sprite {
  return {
    kind: 'text',
    x,
    y: y - CH / 2 + 3.5,
    text,
    size: 5,
    role: red ? 'x' : 'text',
  }
}

/** Both parts of a card to (x, y). */
function slide(x: number, y: number): { face: Patch; index: Patch } {
  return { face: { x, y }, index: { x, y: y - CH / 2 + 3.5 } }
}

/** Covered cards that never move: plain faces fanned down a column. */
const DEPTHS = [2, 2, 3, 3, 3, 2, 2, 3]

export default function freecell(): Scene {
  const board: Sprite[] = [
    // The eight places of the top row: free cells, then foundations.
    ...Array.from({ length: 8 }, (_, i): Sprite => ({
      kind: 'rect',
      x: colX(i),
      y: TOP_Y,
      w: CW,
      h: CH,
      r: 1.5,
      role: 'muted',
      stroke: true,
    })),
    ...DEPTHS.flatMap((n, i) =>
      Array.from({ length: n }, (_, d) => face(colX(i), depthY(d))),
    ),
    // The black 8 the red 7 goes on.
    face(colX(4), depthY(3)),
    index(colX(4), depthY(3), '8♣', false),
  ]

  const card = (col: number, depth: number, text: string, red: boolean) => ({
    face: face(colX(col), depthY(depth)),
    index: index(colX(col), depthY(depth), text, red),
  })
  const aceH = card(0, 2, 'A♥', true)
  const nine = card(0, 3, '9♣', false)
  const twoH = card(2, 3, '2♥', true)
  const seven = card(6, 2, '7♦', true)
  const threeH = card(1, 2, '3♥', true)

  const cell = slide(colX(0), TOP_Y)
  const hearts = slide(colX(5), TOP_Y)
  const onEight = slide(colX(4), depthY(4))

  return {
    width: W,
    height: H,
    board,
    sprites: {
      aceH: aceH.face,
      aceHI: aceH.index,
      nine: nine.face,
      nineI: nine.index,
      twoH: twoH.face,
      twoHI: twoH.index,
      threeH: threeH.face,
      threeHI: threeH.index,
      seven: seven.face,
      sevenI: seven.index,
    },
    steps: [
      // 9♣ parked in a free cell uncovers the A♥...
      { nine: cell.face, nineI: cell.index },
      // ...which goes up to the hearts foundation.
      { aceH: hearts.face, aceHI: hearts.index },
      { twoH: hearts.face, twoHI: hearts.index },
      // A red 7 on a black 8.
      { seven: onEight.face, sevenI: onEight.index },
      { threeH: hearts.face, threeHI: hearts.index },
    ],
  }
}
