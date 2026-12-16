import { hide, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Mancala: the bottom player sows the three seeds in their pit 2. The last
 * one lands in their empty pit 5, so it and the six seeds opposite are
 * captured into their store.
 *
 * Holes are numbered as the game numbers them: 0-5 the bottom row left to
 * right, 6 the bottom store on the right, 7-12 the top row right to left, 13
 * the top store on the left.
 */
const W = 120
const H = 64
const COLUMN = 13
const LEFT = (W - 8 * COLUMN) / 2
const TOP_Y = 24
const BOTTOM_Y = 42
const PIT = 11

/** Screen column (0-7) and row centre of each hole. */
function place(hole: number): { x: number; y: number } {
  if (hole === 6) return { x: columnX(7), y: (TOP_Y + BOTTOM_Y) / 2 }
  if (hole === 13) return { x: columnX(0), y: (TOP_Y + BOTTOM_Y) / 2 }
  if (hole < 6) return { x: columnX(hole + 1), y: BOTTOM_Y }
  return { x: columnX(13 - hole), y: TOP_Y }
}

function columnX(column: number): number {
  return LEFT + (column + 0.5) * COLUMN
}

// 48 seeds in all, as on a real board.
const START = [2, 3, 1, 4, 0, 5, 7, 2, 6, 4, 1, 3, 5, 5]

function counts(values: Record<number, number>): Record<string, Patch> {
  const patch: Record<string, Patch> = {}
  for (const [hole, n] of Object.entries(values)) {
    patch[`n${hole}`] = { text: String(n) }
  }
  return patch
}

export default function mancala(): Scene {
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: W / 2,
      y: (TOP_Y + BOTTOM_Y) / 2,
      w: 8 * COLUMN + 4,
      h: BOTTOM_Y - TOP_Y + PIT + 6,
      r: 6,
      role: 'muted',
    },
  ]
  for (let hole = 0; hole < 14; hole++) {
    const store = hole === 6 || hole === 13
    board.push({
      kind: 'rect',
      ...place(hole),
      w: PIT,
      h: store ? BOTTOM_Y - TOP_Y + PIT : PIT,
      r: PIT / 2,
      role: 'bg',
      outlined: true,
    })
  }

  const sprites: Record<string, Sprite> = {
    // The pit being sown, then the pit the last seed landed in.
    ring: {
      kind: 'rect',
      ...place(1),
      w: PIT + 3,
      h: PIT + 3,
      r: (PIT + 3) / 2,
      role: 'win',
      stroke: true,
      hidden: true,
    },
  }
  START.forEach((n, hole) => {
    sprites[`n${hole}`] = {
      kind: 'text',
      ...place(hole),
      text: String(n),
      size: 6,
      role: 'text',
    }
  })

  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      { ring: show },
      counts({ 1: 0, 2: 2 }),
      counts({ 3: 5 }),
      { ...counts({ 4: 1 }), ring: place(4) },
      { n4: { role: 'win' }, n8: { role: 'win' } },
      {
        n4: { text: '0', role: 'text' },
        n8: { text: '0', role: 'text' },
        n6: { text: '14', role: 'win' },
        ring: hide,
      },
    ],
  }
}
