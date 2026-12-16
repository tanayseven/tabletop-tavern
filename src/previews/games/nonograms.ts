import { allLines, at, show, type Board } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/** The little house the game's tests use as their reference puzzle. */
const HOUSE = ['..#..', '.###.', '#####', '.#.#.', '.###.']
const ROW_CLUES = ['1', '3', '5', '1 1', '3']
const COLUMN_CLUES = [['1'], ['4'], ['3', '1'], ['4'], ['1']]

/**
 * Rows of a 5 by 5 puzzle are shaded one at a time, the fullest first; each
 * row's clue is struck through as it matches, and the last row completes the
 * picture -- every column clue struck at once, and the grid ringed.
 */
export default function nonograms(): Scene {
  const cell = 9
  const band = 20
  // The clue band sits above and to the left of the grid, so the whole
  // square is centred rather than the grid alone.
  const b: Board = {
    x: (W - band - 5 * cell) / 2 + band,
    y: 17,
    cols: 5,
    rows: 5,
    cell,
  }

  const clueText = (text: string, x: number, y: number): Sprite => ({
    kind: 'text',
    x,
    y,
    text,
    size: 6,
    role: 'text',
  })

  const fixed: Sprite[] = [...allLines(b, 'grid')]
  const rowClueX = b.x - 8
  ROW_CLUES.forEach((text, r) => {
    fixed.push(clueText(text, rowClueX, at(b, 0, r).y))
  })
  COLUMN_CLUES.forEach((lines, c) => {
    const { x } = at(b, c, 0)
    lines.forEach((text, k) => {
      fixed.push(clueText(text, x, b.y - 4 - (lines.length - 1 - k) * 6))
    })
  })

  const sprites: Record<string, Sprite> = {}
  HOUSE.forEach((row, r) => {
    ;[...row].forEach((ch, c) => {
      if (ch !== '#') return
      sprites[`c${r}_${c}`] = {
        kind: 'rect',
        ...at(b, c, r),
        w: cell - 1.5,
        h: cell - 1.5,
        role: 'grid',
        hidden: true,
      }
    })
    sprites[`r${r}`] = {
      kind: 'line',
      x: rowClueX - 7,
      y: at(b, 0, r).y,
      w: 14,
      h: 0,
      role: 'muted',
      hidden: true,
    }
  })
  // Each number of a column clue is struck across, as the game strikes it,
  // rather than one line drawn down through the stack.
  COLUMN_CLUES.forEach((lines, c) => {
    const { x } = at(b, c, 0)
    lines.forEach((_, k) => {
      sprites[`k${c}_${k}`] = {
        kind: 'line',
        x: x - 3,
        y: b.y - 4 - (lines.length - 1 - k) * 6,
        w: 6,
        h: 0,
        role: 'muted',
        hidden: true,
      }
    })
  })
  sprites.ring = {
    kind: 'rect',
    x: b.x + 2.5 * cell,
    y: b.y + 2.5 * cell,
    w: 5 * cell + 2,
    h: 5 * cell + 2,
    role: 'win',
    stroke: true,
    hidden: true,
  }

  const shadeRow = (r: number): Record<string, Patch> => {
    const step: Record<string, Patch> = { [`r${r}`]: show }
    ;[...HOUSE[r]].forEach((ch, c) => {
      if (ch === '#') step[`c${r}_${c}`] = show
    })
    return step
  }

  const solved: Record<string, Patch> = { ...shadeRow(3), ring: show }
  COLUMN_CLUES.forEach((lines, c) => {
    lines.forEach((_, k) => {
      solved[`k${c}_${k}`] = show
    })
  })

  return {
    width: W,
    height: H,
    board: fixed,
    sprites,
    steps: [shadeRow(2), shadeRow(1), shadeRow(4), shadeRow(0), solved],
  }
}
