import { show } from '../kit'
import type { Patch, Role, Scene, Sprite } from '../scene'

/**
 * Five-Letter Word Guess: three guesses typed and marked against PLANT. TREAT
 * finds the T and an A, BLAST pins L, A and T in place, and PLANT fills the
 * row in the right-place colour.
 */
const W = 120
const H = 64
const TILE = 12
const GAP = 2
const COLS = 5
const ROWS = 4
const LEFT = (W - (COLS * TILE + (COLS - 1) * GAP)) / 2
const TOP = (H - (ROWS * TILE + (ROWS - 1) * GAP)) / 2

/** R right place, E elsewhere, '.' not in the word. */
const GUESSES: [string, string][] = [
  ['TREAT', '...ER'],
  ['BLAST', '.RR.R'],
  ['PLANT', 'RRRRR'],
]

const FILL: Record<string, Role> = { R: 'o', E: 'win', '.': 'muted' }

function centre(col: number, row: number) {
  return {
    x: LEFT + col * (TILE + GAP) + TILE / 2,
    y: TOP + row * (TILE + GAP) + TILE / 2,
  }
}

export default function fiveLetterWordGuess(): Scene {
  const board: Sprite[] = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      board.push({
        kind: 'rect',
        ...centre(c, r),
        w: TILE,
        h: TILE,
        r: 1.5,
        role: 'bg',
        outlined: true,
      })
    }
  }

  const sprites: Record<string, Sprite> = {}
  const steps: Record<string, Patch>[] = []
  GUESSES.forEach(([word, marks], r) => {
    const typed: Record<string, Patch> = {}
    const marked: Record<string, Patch> = {}
    for (let c = 0; c < COLS; c++) {
      sprites[`f${r}${c}`] = {
        kind: 'rect',
        ...centre(c, r),
        w: TILE,
        h: TILE,
        r: 1.5,
        role: FILL[marks[c]],
        hidden: true,
      }
      sprites[`l${r}${c}`] = {
        kind: 'text',
        ...centre(c, r),
        text: word[c],
        size: 8,
        role: 'text',
        hidden: true,
      }
      typed[`l${r}${c}`] = show
      // Letters turn to the background colour on a filled tile.
      marked[`f${r}${c}`] = show
      marked[`l${r}${c}`] = { role: 'bg' }
    }
    steps.push(typed, marked)
  })

  return { width: W, height: H, board, sprites, steps }
}
