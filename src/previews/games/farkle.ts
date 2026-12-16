import { show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Farkle: six dice rolled. The lone 1 is kept and the other five rolled
 * again; they come up with three more 1s, which are kept too, and the turn is
 * banked for 1,100.
 */
const W = 120
const H = 64
const SIZE = 14
const GAP = 3
const LEFT = (W - (6 * SIZE + 5 * GAP)) / 2
const Y = 38

function dieX(i: number): number {
  return LEFT + i * (SIZE + GAP) + SIZE / 2
}

/** Patches the faces of the dice named in `values`, by position. */
function faces(values: Record<number, string>): Record<string, Patch> {
  const patch: Record<string, Patch> = {}
  for (const [i, text] of Object.entries(values)) patch[`f${i}`] = { text }
  return patch
}

function kept(...dice: number[]): Record<string, Patch> {
  return Object.fromEntries(dice.map((i) => [`k${i}`, show]))
}

export default function farkle(): Scene {
  const board: Sprite[] = Array.from({ length: 6 }, (_, i) => ({
    kind: 'rect',
    x: dieX(i),
    y: Y,
    w: SIZE,
    h: SIZE,
    r: 2.5,
    role: 'bg',
    outlined: true,
  }))
  const sprites: Record<string, Sprite> = {
    total: { kind: 'text', x: W / 2, y: 14, text: '0', size: 9, role: 'muted' },
  }
  for (let i = 0; i < 6; i++) {
    // The kept marker: an outline a little larger than the die.
    sprites[`k${i}`] = {
      kind: 'rect',
      x: dieX(i),
      y: Y,
      w: SIZE + 3,
      h: SIZE + 3,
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
  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      faces({ 0: '1', 1: '5', 2: '2', 3: '3', 4: '6', 5: '6' }),
      { ...kept(0), total: { text: '100' } },
      // The kept 1 goes aside, dimmed; the other five are rolled again.
      {
        f0: { role: 'muted' },
        ...faces({ 1: '1', 2: '4', 3: '1', 4: '1', 5: '2' }),
      },
      { ...kept(1, 3, 4), total: { text: '1,100' } },
      { total: { text: 'Banked 1,100', role: 'win' } },
    ],
  }
}
