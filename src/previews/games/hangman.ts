import { show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

const W = 120
const H = 64

/** The word's five slots, left to right, on the right of the card. */
const SLOT_X0 = 52
const SLOT_W = 13
const LETTER_Y = 36

/**
 * A round of Hangman: T fills both its blanks at once, two misses draw the
 * head and body, and the last letters solve OTTER before the figure is done.
 */
export default function hangman(): Scene {
  const word = 'OTTER'
  const slotX = (i: number) => SLOT_X0 + (i + 0.5) * SLOT_W

  const line = (x: number, y: number, w: number, h: number): Sprite => ({
    kind: 'line',
    x,
    y,
    w,
    h,
    role: 'grid',
  })

  const board: Sprite[] = [
    // The frame is there from the start, as in the game.
    line(8, 56, 30, 0),
    line(16, 56, 0, -48),
    line(16, 8, 20, 0),
    line(36, 8, 0, 7),
  ]
  for (let i = 0; i < word.length; i++) {
    board.push(line(slotX(i) - 5, LETTER_Y + 7, 10, 0))
  }

  const sprites: Record<string, Sprite> = {
    head: {
      kind: 'circle',
      x: 36,
      y: 20,
      r: 5,
      role: 'x',
      stroke: true,
      hidden: true,
    },
    body: { kind: 'line', x: 36, y: 25, w: 0, h: 16, role: 'x', hidden: true },
  }
  ;[...word].forEach((letter, i) => {
    sprites[`l${i}`] = {
      kind: 'text',
      x: slotX(i),
      y: LETTER_Y,
      text: letter,
      size: 11,
      role: 'text',
      hidden: true,
    }
  })

  /** Shows every slot holding `letter`, the way a right guess fills them. */
  const reveal = (letter: string): Record<string, Patch> => {
    const patch: Record<string, Patch> = {}
    ;[...word].forEach((l, i) => {
      if (l === letter) patch[`l${i}`] = show
    })
    return patch
  }

  const solved: Record<string, Patch> = { ...reveal('R') }
  for (let i = 0; i < word.length; i++) {
    solved[`l${i}`] = { hidden: false, role: 'win' }
  }

  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      reveal('T'),
      { head: show },
      reveal('E'),
      { body: show },
      reveal('O'),
      solved,
    ],
  }
}
