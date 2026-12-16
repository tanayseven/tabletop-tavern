import { at, board as grid, glyph, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Killer Sudoku: a close-up of six columns by three rows, empty but for the
 * cage totals. A four-cell cage of 22 is filled in, digit by digit, and its
 * outline lights when it adds up; then a two-cell 7 does the same.
 */
const W = 120
const H = 64

/** The digits under the close-up, by row. */
const DIGITS = ['876951', '325684', '491237']

/** Cages as `[col, row, cols, rows]` rectangles, each with its total. */
const CAGES: [number, number, number, number][] = [
  [0, 0, 1, 2],
  [1, 0, 2, 1],
  [1, 1, 2, 1],
  [0, 2, 3, 1],
  [3, 0, 1, 3],
  [4, 0, 2, 1],
  [4, 1, 2, 2],
]

export default function killerSudoku(): Scene {
  const b = grid(6, 3, 16, W, H)
  const total = (c: number, r: number, cols: number, rows: number) => {
    let sum = 0
    for (let y = r; y < r + rows; y++) {
      for (let x = c; x < c + cols; x++) sum += Number(DIGITS[y][x])
    }
    return sum
  }
  /** A cage's outline, set just inside its cells. */
  const outline = (
    [c, r, cols, rows]: [number, number, number, number],
    role: Sprite['role'],
    hidden: boolean,
  ): Sprite => ({
    kind: 'rect',
    x: b.x + (c + cols / 2) * b.cell,
    y: b.y + (r + rows / 2) * b.cell,
    w: cols * b.cell - 4,
    h: rows * b.cell - 4,
    r: 1,
    role,
    stroke: true,
    hidden,
  })

  const board: Sprite[] = []
  // Thin cell lines, a heavier box line down the middle, and the border.
  for (let c = 1; c < 6; c++) {
    board.push({
      kind: 'line',
      x: b.x + c * b.cell,
      y: b.y,
      w: 0,
      h: 3 * b.cell,
      role: c === 3 ? 'grid' : 'muted',
    })
  }
  for (let r = 1; r < 3; r++) {
    board.push({
      kind: 'line',
      x: b.x,
      y: b.y + r * b.cell,
      w: 6 * b.cell,
      h: 0,
      role: 'muted',
    })
  }
  board.push({
    kind: 'rect',
    ...at(b, 2.5, 1),
    w: 6 * b.cell,
    h: 3 * b.cell,
    role: 'grid',
    stroke: true,
  })
  for (const cage of CAGES) {
    const [c, r] = cage
    board.push(outline(cage, 'muted', false))
    board.push({
      kind: 'text',
      x: b.x + c * b.cell + 4.5,
      y: b.y + r * b.cell + 4.5,
      text: String(total(...cage)),
      size: 4.5,
      role: 'text',
    })
  }

  // The two cages that get filled: 22 (bottom right) and 7 (middle left).
  const fills: [number, number][] = [
    [4, 1],
    [5, 1],
    [4, 2],
    [5, 2],
    [1, 1],
    [2, 1],
  ]
  const sprites: Record<string, Sprite> = {}
  fills.forEach(([c, r], i) => {
    sprites[`d${i}`] = {
      ...glyph(b, DIGITS[r][c], c, r, 'o'),
      y: at(b, c, r).y + 1.5,
      size: 9,
    }
  })
  sprites.big = outline(CAGES[6], 'win', true)
  sprites.small = outline(CAGES[2], 'win', true)

  const steps: Record<string, Patch>[] = [
    { d0: show },
    { d1: show },
    { d2: show },
    { d3: show, big: show },
    { d4: show },
    { d5: show, small: show },
  ]
  return { width: W, height: H, board, sprites, steps }
}
