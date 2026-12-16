import { show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * Liar's Dice: your five dice along the top, the computer's hidden ones along
 * the bottom. You bid 3 fours, it bluffs 5 fours, you call "Liar!", and the
 * cups lift: only three dice count, so the bid fails and it loses a die.
 */
const W = 120
const H = 64
const SIZE = 11
const GAP = 3
const LEFT = (W - (5 * SIZE + 4 * GAP)) / 2
const TOP = 11
const BOTTOM = 53

const YOURS = ['1', '2', '4', '4', '6']
const THEIRS = ['2', '3', '5', '6', '6']
/** Your 1 (wild) and two 4s: the only dice that count toward fours. */
const COUNTING = [0, 2, 3]

function dieX(i: number): number {
  return LEFT + i * (SIZE + GAP) + SIZE / 2
}

function die(i: number, y: number): Sprite {
  return {
    kind: 'rect',
    x: dieX(i),
    y,
    w: SIZE,
    h: SIZE,
    r: 2,
    role: 'bg',
    outlined: true,
  }
}

function face(
  i: number,
  y: number,
  text: string,
  role: Sprite['role'],
): Sprite {
  return { kind: 'text', x: dieX(i), y, text, size: 7, role }
}

/** Shows the computer's dice, face up. */
function reveal(): Record<string, Patch> {
  return Object.fromEntries(
    THEIRS.map((text, i) => [`t${i}`, { text, role: 'text' as const }]),
  )
}

export default function liarsDice(): Scene {
  const board: Sprite[] = []
  for (let i = 0; i < 5; i++) board.push(die(i, TOP))
  for (let i = 0; i < 4; i++) board.push(die(i, BOTTOM))

  const sprites: Record<string, Sprite> = {
    // The computer's fifth die is a sprite, so losing it can empty the slot.
    lost: die(4, BOTTOM),
    bid: { kind: 'text', x: W / 2, y: H / 2, text: '', size: 9, role: 'muted' },
  }
  YOURS.forEach((text, i) => {
    sprites[`y${i}`] = face(i, TOP, text, 'text')
  })
  for (let i = 0; i < 5; i++) sprites[`t${i}`] = face(i, BOTTOM, '?', 'muted')
  for (const i of COUNTING) {
    sprites[`k${i}`] = {
      kind: 'rect',
      x: dieX(i),
      y: TOP,
      w: SIZE + 3,
      h: SIZE + 3,
      r: 3,
      role: 'win',
      stroke: true,
      hidden: true,
    }
  }

  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      { bid: { text: 'You: 3 fours', role: 'x' } },
      { bid: { text: 'Them: 5 fours', role: 'o' } },
      { bid: { text: 'Liar!', role: 'win', size: 11 } },
      reveal(),
      {
        ...Object.fromEntries(COUNTING.map((i) => [`k${i}`, show])),
        bid: { text: 'Only 3 — bid fails', role: 'text', size: 8 },
      },
      {
        lost: { stroke: true, outlined: false, role: 'muted' },
        t4: { text: '' },
      },
    ],
  }
}
