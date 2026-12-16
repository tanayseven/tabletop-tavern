import { hide, show } from '../kit'
import type { Patch, Role, Scene, Sprite } from '../scene'

/**
 * Pyramid Solitaire: a small pyramid with the stock and waste beside it. A 6
 * and a 7 are picked and leave together, a Queen turned from the stock pairs
 * with an Ace, and a King goes on its own -- every removal making 13.
 */
const W = 120
const H = 64
const CW = 11
const CH = 15
/** Horizontal step between cards in a row, and vertical step between rows. */
const STEP_X = 12
const STEP_Y = 7.5
const ROWS = 4
const LEFT = 44 - ((ROWS - 1) * STEP_X) / 2
const TOP = 12

/** Centre of the card at `index` in `row` (0 is the top row). */
function place(row: number, index: number) {
  return {
    x: LEFT + (ROWS - 1 - row) * (STEP_X / 2) + index * STEP_X,
    y: TOP + row * STEP_Y + CH / 2,
  }
}

function card(x: number, y: number, hidden = false): Sprite {
  return {
    kind: 'rect',
    x,
    y,
    w: CW,
    h: CH,
    r: 1.5,
    role: 'bg',
    outlined: true,
    hidden,
  }
}

/** The corner index, in the card's top half so it shows when overlapped. */
function label(
  x: number,
  y: number,
  text: string,
  role: Role,
  hidden = false,
): Sprite {
  return { kind: 'text', x, y: y - 3.5, text, size: 4.5, role, hidden }
}

function ring(x: number, y: number): Sprite {
  return {
    kind: 'rect',
    x,
    y,
    w: CW + 3,
    h: CH + 3,
    r: 2,
    role: 'win',
    stroke: true,
    hidden: true,
  }
}

const UPPER = [['5♣'], ['9♠', '3♥'], ['8♦', '2♠', '10♣']]
/** The bottom row: the only cards free at the start. */
const BOTTOM: [string, Role][] = [
  ['6♠', 'text'],
  ['7♥', 'x'],
  ['A♣', 'text'],
  ['K♦', 'x'],
]

const STOCK = { x: 100, y: 22 }
const WASTE = { x: 100, y: 46 }

function gone(...ids: string[]): Record<string, Patch> {
  return Object.fromEntries(ids.map((id) => [id, hide]))
}

export default function pyramidSolitaire(): Scene {
  const board: Sprite[] = []
  UPPER.forEach((row, r) =>
    row.forEach((text, i) => {
      const { x, y } = place(r, i)
      const red = text.endsWith('♥') || text.endsWith('♦')
      board.push(card(x, y), label(x, y, text, red ? 'x' : 'text'))
    }),
  )
  board.push({ ...card(STOCK.x, STOCK.y), role: 'muted' })

  const sprites: Record<string, Sprite> = {}
  BOTTOM.forEach(([text, role], i) => {
    const { x, y } = place(ROWS - 1, i)
    sprites[`c${i}`] = card(x, y)
    sprites[`t${i}`] = label(x, y, text, role)
    sprites[`r${i}`] = ring(x, y)
  })
  sprites.w = card(WASTE.x, WASTE.y, true)
  sprites.wt = label(WASTE.x, WASTE.y, 'Q♥', 'x', true)
  sprites.wr = ring(WASTE.x, WASTE.y)

  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      { r0: show }, // the 6♠ picked
      { r1: show }, // and the 7♥: 13
      gone('c0', 't0', 'r0', 'c1', 't1', 'r1'),
      { w: show, wt: show }, // a Queen from the stock
      { wr: show },
      { r2: show }, // with the A♣: 13
      gone('w', 'wt', 'wr', 'c2', 't2', 'r2'),
      gone('c3', 't3'), // a King on its own
    ],
  }
}
