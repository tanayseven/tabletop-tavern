import { hide, show } from '../kit'
import type { Patch, Role, Scene, Sprite } from '../scene'

/**
 * Code Breaker: a hidden code at the top and guesses filling in beneath it,
 * each answered by solid marks (right place) and rings (wrong place). The
 * third guess earns four solid marks and the code lifts into view.
 */
const W = 120
const H = 64
const PEG_X = [38, 49, 60, 71]
const MARK_X = [83, 90]
const CODE_Y = 8
const ROW_Y = [20, 32, 44, 56]
const R = 4

/** Colours 1 to 4 as the preview draws them. */
const COLOUR: Record<number, Role> = { 1: 'x', 2: 'o', 3: 'win', 4: 'grid' }

const CODE = [3, 1, 4, 2]

/** Each guess, with its right-place and wrong-place counts. */
const GUESSES: [number[], number, number][] = [
  [[1, 1, 2, 2], 2, 0],
  [[2, 1, 3, 4], 1, 3],
  [[3, 1, 4, 2], 4, 0],
]

/** Where the i-th feedback mark of a row sits: two columns, two rows. */
function markAt(row: number, i: number) {
  return {
    x: MARK_X[i % 2],
    y: ROW_Y[row] + (i < 2 ? -2.8 : 2.8),
  }
}

export default function codeBreaker(): Scene {
  const board: Sprite[] = [
    {
      kind: 'rect',
      x: 64,
      y: 32,
      w: 66,
      h: 62,
      r: 3,
      role: 'bg',
      outlined: true,
    },
    { kind: 'line', x: 31, y: 14, w: 66, h: 0, role: 'grid' },
  ]
  // Every row drawn from the start, empty until used.
  for (const y of ROW_Y) {
    for (const x of PEG_X) {
      board.push({ kind: 'circle', x, y, r: R, role: 'muted', stroke: true })
    }
  }

  const sprites: Record<string, Sprite> = {}
  CODE.forEach((_, i) => {
    sprites[`c${i}`] = {
      kind: 'circle',
      x: PEG_X[i],
      y: CODE_Y,
      r: R,
      role: 'muted',
    }
    sprites[`q${i}`] = {
      kind: 'text',
      x: PEG_X[i],
      y: CODE_Y,
      text: '?',
      size: 6,
      role: 'text',
    }
  })
  GUESSES.forEach(([guess, right, wrong], row) => {
    guess.forEach((colour, i) => {
      sprites[`g${row}${i}`] = {
        kind: 'circle',
        x: PEG_X[i],
        y: ROW_Y[row],
        r: R,
        role: COLOUR[colour],
        hidden: true,
      }
    })
    for (let i = 0; i < right + wrong; i++) {
      sprites[`m${row}${i}`] = {
        kind: 'circle',
        ...markAt(row, i),
        r: 1.6,
        role: 'text',
        stroke: i >= right,
        hidden: true,
      }
    }
  })

  const steps: Record<string, Patch>[] = []
  GUESSES.forEach(([guess, right, wrong], row) => {
    steps.push(
      Object.fromEntries(guess.map((_, i) => [`g${row}${i}`, show])),
      Object.fromEntries(
        Array.from({ length: right + wrong }, (_, i) => [`m${row}${i}`, show]),
      ),
    )
  })
  // Cracked: the code lifts into view.
  const reveal: Record<string, Patch> = {}
  CODE.forEach((colour, i) => {
    reveal[`c${i}`] = { role: COLOUR[colour] }
    reveal[`q${i}`] = hide
  })
  steps.push(reveal)

  return { width: W, height: H, board, sprites, steps }
}
