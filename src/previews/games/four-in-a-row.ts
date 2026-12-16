import { at, board, disc, moveTo } from '../kit'
import type { Scene, Sprite } from '../scene'

const W = 120
const H = 64

/**
 * Four in a Row: discs drop down their columns, each appearing at the top and
 * falling to the lowest free space, until Solid lines up four across the
 * bottom row and the line lights up. Solid discs are filled and Ring discs
 * hollow, as on the real board.
 */
export default function fourInARow(): Scene {
  const b = board(7, 6, 9, W, H)
  const BOTTOM = 5

  // The frame, and an empty hole at every space.
  const holes: Sprite[] = [
    {
      kind: 'rect',
      ...at(b, 3, 2.5),
      w: 7 * b.cell,
      h: 6 * b.cell,
      role: 'grid',
      stroke: true,
    },
  ]
  for (let c = 0; c < 7; c++) {
    for (let r = 0; r < 6; r++) {
      holes.push({ ...disc(b, c, r, 'muted', false), stroke: true })
    }
  }

  // [column, landing row, side]. Solid takes columns 4, 3 and 5, Ring stacks
  // on each, and Solid's disc in column 2 completes the bottom row.
  const drops: [number, number, 'x' | 'o'][] = [
    [3, BOTTOM, 'x'],
    [3, BOTTOM - 1, 'o'],
    [2, BOTTOM, 'x'],
    [2, BOTTOM - 1, 'o'],
    [4, BOTTOM, 'x'],
    [4, BOTTOM - 1, 'o'],
    [1, BOTTOM, 'x'],
  ]

  const sprites: Record<string, Sprite> = {}
  drops.forEach(([c, , role], i) => {
    // Waiting, hidden, above its column; the step that shows it also drops it.
    sprites[`d${i}`] = { ...disc(b, c, 0, role), stroke: role === 'o' }
  })
  const from = at(b, 1, BOTTOM)
  const to = at(b, 4, BOTTOM)
  sprites.line = {
    kind: 'line',
    ...from,
    w: to.x - from.x,
    h: to.y - from.y,
    role: 'win',
    hidden: true,
  }

  const winners = drops
    .map(([, , role], i) => (role === 'x' ? `d${i}` : null))
    .filter((id): id is string => id !== null)

  return {
    width: W,
    height: H,
    board: holes,
    sprites,
    steps: [
      ...drops.map(([c, r], i) => ({
        [`d${i}`]: { hidden: false, ...moveTo(b, c, r) },
      })),
      {
        line: { hidden: false },
        ...Object.fromEntries(winners.map((id) => [id, { role: 'win' }])),
      },
    ],
  }
}
