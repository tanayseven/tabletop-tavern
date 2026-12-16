import { show } from '../kit'
import type { Patch, Scene, Sprite } from '../scene'

/**
 * A line of play growing from both ends: a lead, a reply on the right, a
 * double laid crosswise on the left, and the player's last tile going down
 * for a domino. Each tile is a face (a rect) and its numbers (a text), and the
 * two always move together.
 */
const W = 120
const H = 64

const LONG = 18
const SHORT = 9
const LINE_Y = 28

function face(x: number, y: number, crosswise = false): Sprite {
  return {
    kind: 'rect',
    x,
    y,
    w: crosswise ? SHORT : LONG,
    h: crosswise ? LONG : SHORT,
    r: 1.5,
    role: 'bg',
    outlined: true,
  }
}

function numbers(x: number, y: number, text: string, role: Sprite['role']) {
  return { kind: 'text', x, y, text, size: 5.5, role } satisfies Sprite
}

/** Both halves of a tile to (x, y). */
function slide(x: number, y: number): Patch {
  return { x, y }
}

export default function dominoes(): Scene {
  // The player's hand along the bottom; the opponent's tiles face down along
  // the top until they are played.
  const handY = 54
  const backY = 9
  const sprites: Record<string, Sprite> = {
    lead: face(36, handY),
    leadN: numbers(36, handY, '6 4', 'text'),
    dbl: face(60, handY),
    dblN: numbers(60, handY, '6 6', 'text'),
    last: face(84, handY),
    lastN: numbers(84, handY, '1 6', 'text'),
    r1: { ...face(70, backY), role: 'muted' },
    r1N: { ...numbers(70, backY, '4 2', 'text'), hidden: true },
    r2: { ...face(92, backY), role: 'muted' },
    r2N: { ...numbers(92, backY, '2 5', 'text'), hidden: true },
  }

  // Line positions, left to right: 1-6, the crosswise 6-6, the 6-4 lead,
  // then 4-2 and 2-5 on the right.
  const at = { last: 31, dbl: 45, lead: 59, r1: 78, r2: 97 }

  return {
    width: W,
    height: H,
    board: [
      // The felt.
      {
        kind: 'rect',
        x: W / 2,
        y: LINE_Y,
        w: 112,
        h: 26,
        r: 3,
        role: 'o',
        stroke: true,
      },
    ],
    sprites,
    steps: [
      { lead: slide(at.lead, LINE_Y), leadN: slide(at.lead, LINE_Y) },
      {
        r1: { ...slide(at.r1, LINE_Y), role: 'bg' },
        r1N: { ...slide(at.r1, LINE_Y), ...show },
      },
      {
        dbl: { ...slide(at.dbl, LINE_Y), w: SHORT, h: LONG },
        dblN: { ...slide(at.dbl, LINE_Y), text: '6' },
      },
      {
        r2: { ...slide(at.r2, LINE_Y), role: 'bg' },
        r2N: { ...slide(at.r2, LINE_Y), ...show },
      },
      // The last tile: a domino.
      {
        last: { ...slide(at.last, LINE_Y), role: 'win' },
        lastN: slide(at.last, LINE_Y),
      },
    ],
  }
}
