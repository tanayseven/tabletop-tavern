import { hide, show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Yacht: five dice in a row, rolled three times. The 3s are held, the rest
 * rolled again, until all five match and the Yacht box takes its 50.
 */
const W = 120
const H = 64
const SIZE = 14
const GAP = 4
const LEFT = (W - (5 * SIZE + 4 * GAP)) / 2
const Y = 24

function dieX(i: number): number {
  return LEFT + i * (SIZE + GAP) + SIZE / 2
}

/** Patches the faces of the dice named in `faces`, by position. */
function faces(values: Record<number, string>): Record<string, Patch> {
  const patch: Record<string, Patch> = {}
  for (const [i, text] of Object.entries(values)) patch[`f${i}`] = { text }
  return patch
}

function held(...dice: number[]): Record<string, Patch> {
  return Object.fromEntries(dice.map((i) => [`h${i}`, show]))
}

export default function yacht(): Scene {
  const board: Sprite[] = Array.from({ length: 5 }, (_, i) => ({
    kind: 'rect',
    x: dieX(i),
    y: Y,
    w: SIZE,
    h: SIZE,
    r: 2.5,
    role: 'bg',
    outlined: true,
  }))
  const sprites: Record<string, Sprite> = {}
  for (let i = 0; i < 5; i++) {
    // The held marker: an outline a little larger than the die.
    sprites[`h${i}`] = {
      kind: 'rect',
      x: dieX(i),
      y: Y,
      w: SIZE + 4,
      h: SIZE + 4,
      r: 3.5,
      role: 'win',
      stroke: true,
      hidden: true,
    }
    sprites[`f${i}`] = {
      kind: 'text',
      x: dieX(i),
      y: Y,
      text: '',
      size: 9,
      role: 'text',
    }
  }
  sprites.score = {
    kind: 'text',
    x: W / 2,
    y: 50,
    text: 'Yacht 50',
    size: 9,
    role: 'win',
    hidden: true,
  }
  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      faces({ 0: '3', 1: '3', 2: '6', 3: '2', 4: '3' }),
      held(0, 1, 4),
      faces({ 2: '5', 3: '3' }),
      held(3),
      faces({ 2: '3' }),
      { ...held(2), score: show },
      { h0: hide, h1: hide, h2: hide, h3: hide, h4: hide },
    ],
  }
}
