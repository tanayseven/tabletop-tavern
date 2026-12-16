import { allLines, at, board, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/** Easy puzzle 1, the worked example from the game's tests. */
const GRID = ['ARC##', 'LURCH', 'SNARE', 'OTTER', '##EWE']
/** The row typed in during the loop; everything else starts filled. */
const TYPED_ROW = 1

/**
 * A small crossword with one answer left: the selection walks along 4 Across
 * as LURCH is typed in a letter at a time, and the last letter solves the
 * grid -- the highlight gives way to a ring around the whole puzzle.
 */
export default function crossword(): Scene {
  const b = board(5, 5, 11, W, H)

  const fixed: Sprite[] = [...allLines(b, 'grid')]
  const sprites: Record<string, Sprite> = {}

  GRID.forEach((row, r) => {
    ;[...row].forEach((ch, c) => {
      const { x, y } = at(b, c, r)
      if (ch === '#') {
        fixed.push({ kind: 'rect', x, y, w: b.cell, h: b.cell, role: 'grid' })
        return
      }
      const letter: Sprite = {
        kind: 'text',
        x,
        y,
        text: ch,
        size: b.cell * 0.7,
        role: 'text',
      }
      if (r === TYPED_ROW) {
        sprites[`l${c}`] = { ...letter, hidden: true }
      } else {
        fixed.push(letter)
      }
    })
  })

  const rowCentre = at(b, 2, TYPED_ROW)
  // The current answer's band, and the selected square on top of it.
  sprites.word = {
    kind: 'rect',
    x: rowCentre.x,
    y: rowCentre.y,
    w: b.cell * 5 - 1,
    h: b.cell - 1,
    role: 'win',
    stroke: true,
  }
  sprites.cursor = {
    kind: 'rect',
    ...at(b, 0, TYPED_ROW),
    w: b.cell - 3,
    h: b.cell - 3,
    role: 'win',
    stroke: true,
  }
  sprites.ring = {
    kind: 'rect',
    x: b.x + 2.5 * b.cell,
    y: b.y + 2.5 * b.cell,
    w: 5 * b.cell + 3,
    h: 5 * b.cell + 3,
    role: 'win',
    stroke: true,
    hidden: true,
  }

  const steps: Record<string, Patch>[] = []
  for (let c = 0; c < 5; c++) {
    const step: Record<string, Patch> = { [`l${c}`]: show }
    if (c < 4) step.cursor = at(b, c + 1, TYPED_ROW)
    steps.push(step)
  }
  // Solved: the selection highlight is removed and the grid is ringed.
  steps[4] = {
    ...steps[4],
    cursor: { hidden: true },
    word: { hidden: true },
    ring: show,
  }

  return { width: W, height: H, board: fixed, sprites, steps }
}
