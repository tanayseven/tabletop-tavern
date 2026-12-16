import { hide } from '../kit'
import type { Patch, Role, Scene, Sprite } from '../scene'

/**
 * Mahjong Solitaire: two layers of tiles, the upper one drawn a little up and
 * to the left. Three free pairs are picked one tile at a time -- the pick
 * lights up -- and each pair lifts away together. Each tile is a face (a rect)
 * and its mark (a text), and the two always change together.
 */
const W = 120
const H = 64

const TW = 11
const TH = 14
/** How far the upper layer is drawn up and to the left. */
const LIFT = 2

const lowerX = (col: number) => 60 + (col - 2.5) * TW
const lowerY = (row: number) => 32 + (row - 1) * TH
/** The upper layer sits over the middle four columns, straddling the rows. */
const upperX = (col: number) => lowerX(col + 1) - LIFT
const upperY = (row: number) => 32 + (row - 0.5) * TH - LIFT

function face(x: number, y: number): Sprite {
  return {
    kind: 'rect',
    x,
    y,
    w: TW - 1,
    h: TH - 1,
    r: 1.2,
    role: 'bg',
    outlined: true,
  }
}

function mark(x: number, y: number, text: string, role: Role): Sprite {
  return { kind: 'text', x, y, text, size: 6.5, role }
}

/** The tiles that never move, keyed by place: they stay drawn in the board. */
const LOWER_FILLER: Record<string, [string, Role]> = {
  '1,0': ['7', 'x'],
  '2,0': ['N', 'text'],
  '3,0': ['2', 'o'],
  '4,0': ['9', 'x'],
  '0,1': ['5', 'o'],
  '1,1': ['W', 'text'],
  '2,1': ['4', 'x'],
  '3,1': ['8', 'o'],
  '4,1': ['S', 'text'],
  '0,2': ['6', 'x'],
  '1,2': ['1', 'o'],
  '2,2': ['R', 'text'],
  '3,2': ['3', 'x'],
  '4,2': ['☼', 'win'],
}
const UPPER_FILLER: Record<string, [string, Role]> = {
  '1,0': ['2', 'x'],
  '2,0': ['G', 'text'],
  '3,0': ['7', 'o'],
  '0,1': ['N', 'text'],
  '1,1': ['5', 'x'],
  '2,1': ['9', 'o'],
}

/** The three pairs taken off, in order: [layer, col, row] for each tile. */
const PAIRS: [
  [number, number, number],
  [number, number, number],
  string,
  Role,
][] = [
  [[1, 0, 0], [0, 5, 1], 'E', 'text'],
  [[0, 0, 0], [0, 5, 2], '✿', 'win'],
  [[1, 3, 1], [0, 5, 0], '3', 'o'],
]

const place = (layer: number, col: number, row: number) =>
  layer === 0
    ? { x: lowerX(col), y: lowerY(row) }
    : { x: upperX(col), y: upperY(row) }

export default function mahjongSolitaire(): Scene {
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: W / 2 - LIFT / 2,
      y: H / 2 - LIFT / 2,
      w: TW * 6 + 4 + LIFT,
      h: TH * 3 + 4 + LIFT,
      r: 2,
      role: 'muted',
    },
  ]
  for (const [key, [text, role]] of Object.entries(LOWER_FILLER)) {
    const { x, y } = place(
      0,
      ...(key.split(',').map(Number) as [number, number]),
    )
    board.push(face(x, y), mark(x, y, text, role))
  }

  // Sprites paint in order: the lower pieces of the pairs, then the upper
  // layer over them -- which is why the still upper tiles are sprites too.
  const sprites: Record<string, Sprite> = {}
  const tiles = PAIRS.flatMap(([a, b, text, role], k) =>
    [a, b].map((p, n) => ({ id: `p${k}${n}`, p, text, role })),
  ).sort((s, t) => s.p[0] - t.p[0])
  const upperTiles = Object.entries(UPPER_FILLER)
  for (const t of tiles.filter((t) => t.p[0] === 0)) {
    const { x, y } = place(...t.p)
    sprites[t.id] = face(x, y)
    sprites[`${t.id}m`] = mark(x, y, t.text, t.role)
  }
  for (const [key, [text, role]] of upperTiles) {
    const { x, y } = place(
      1,
      ...(key.split(',').map(Number) as [number, number]),
    )
    sprites[`u${key}`] = face(x, y)
    sprites[`u${key}m`] = mark(x, y, text, role)
  }
  for (const t of tiles.filter((t) => t.p[0] === 1)) {
    const { x, y } = place(...t.p)
    sprites[t.id] = face(x, y)
    sprites[`${t.id}m`] = mark(x, y, t.text, t.role)
  }

  // A picked tile lights up; its mark turns plain so it reads on the light.
  const pick = (id: string) => ({
    [id]: { role: 'win' } as Patch,
    [`${id}m`]: { role: 'text' } as Patch,
  })
  const steps: Record<string, Patch>[] = []
  PAIRS.forEach((_, k) => {
    steps.push(pick(`p${k}0`))
    steps.push(pick(`p${k}1`))
    steps.push({
      [`p${k}0`]: hide,
      [`p${k}0m`]: hide,
      [`p${k}1`]: hide,
      [`p${k}1m`]: hide,
    })
  })

  return { width: W, height: H, board, sprites, steps }
}
