import { allLines, at, hide, moveTo, show, type Board } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/** A small forest grid: FOX across, OWL down, ELK diagonally through them. */
const GRID = ['QFOXMT', 'ZJEUPO', 'BNRLGW', 'YCDHKL', 'AVSIJE', 'MUQZRN']

/** Each word, its first and last cell as [column, row], in finding order. */
const WORDS: [string, [number, number], [number, number]][] = [
  ['FOX', [1, 0], [3, 0]],
  ['OWL', [5, 1], [5, 3]],
  ['ELK', [2, 1], [4, 3]],
]

/** Where the list sits, alphabetical as in the game. */
const LIST_X = 92
const LIST_Y: Record<string, number> = { ELK: 18, FOX: 32, OWL: 46 }

/**
 * A word search being worked: a start letter is ringed, the word's last letter
 * tapped, and a stroke runs along the found word while it is struck off the
 * list beside the grid -- across, then down, then diagonally.
 */
export default function wordSearch(): Scene {
  const b: Board = { x: 8, y: 5, cols: 6, rows: 6, cell: 9 }

  const fixed: Sprite[] = [...allLines(b, 'muted')]
  GRID.forEach((row, r) => {
    ;[...row].forEach((letter, c) => {
      fixed.push({
        kind: 'text',
        ...at(b, c, r),
        text: letter,
        size: 6.5,
        role: 'text',
      })
    })
  })
  for (const [word] of WORDS) {
    fixed.push({
      kind: 'text',
      x: LIST_X,
      y: LIST_Y[word],
      text: word,
      size: 8,
      role: 'text',
    })
  }

  const sprites: Record<string, Sprite> = {
    start: {
      kind: 'circle',
      ...at(b, ...WORDS[0][1]),
      r: b.cell * 0.45,
      role: 'o',
      stroke: true,
      hidden: true,
    },
  }
  WORDS.forEach(([word, from, to]) => {
    const a = at(b, ...from)
    const z = at(b, ...to)
    sprites[word] = {
      kind: 'line',
      ...a,
      w: z.x - a.x,
      h: z.y - a.y,
      role: 'win',
      hidden: true,
    }
    sprites[`${word}-struck`] = {
      kind: 'line',
      x: LIST_X - 10,
      y: LIST_Y[word],
      w: 20,
      h: 0,
      role: 'win',
      hidden: true,
    }
  })

  const steps: Record<string, Patch>[] = []
  WORDS.forEach(([word, from]) => {
    steps.push({ start: { ...moveTo(b, ...from), ...show } })
    steps.push({ start: hide, [word]: show, [`${word}-struck`]: show })
  })

  return { width: W, height: H, board: fixed, sprites, steps }
}
