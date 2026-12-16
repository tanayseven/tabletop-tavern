import { show } from '../kit'
import type { Scene, Sprite } from '../scene'

/**
 * Darts: on 100, a treble 20 leaves 40, the sight moves up to double 20, and
 * the second dart checks out -- "Game shot". The board is the real layout in
 * miniature: double and treble rings, the bulls, and the twenty wires.
 */
const W = 120
const H = 64
const CX = 60
const CY = 33
/** Board units to viewBox units: the scoring area's 170 becomes 22. */
const K = 22 / 170

/** A point `r` board units straight up from the centre, towards the 20. */
function up(r: number) {
  return { x: CX, y: CY - r * K }
}

function ring(r: number, role: Sprite['role']): Sprite {
  return { kind: 'circle', x: CX, y: CY, r: r * K, role }
}

export default function darts(): Scene {
  const board: Sprite[] = [
    { kind: 'circle', x: CX, y: CY, r: 29, role: 'grid' },
    ring(170, 'x'),
    ring(162, 'bg'),
    ring(107, 'o'),
    ring(99, 'bg'),
    ring(15.9, 'o'),
    ring(6.35, 'x'),
  ]
  // The wires between the numbers, from the outer bull to the double ring.
  for (let i = 0; i < 20; i++) {
    const a = ((i * 18 + 9) * Math.PI) / 180
    const r0 = 15.9 * K
    const r1 = 170 * K
    board.push({
      kind: 'line',
      x: CX + r0 * Math.sin(a),
      y: CY - r0 * Math.cos(a),
      w: (r1 - r0) * Math.sin(a),
      h: -(r1 - r0) * Math.cos(a),
      role: 'grid',
    })
  }
  board.push({ kind: 'text', ...up(196), text: '20', size: 4.5, role: 'bg' })

  const treble = up(103)
  const double = up(166)
  const sprites: Record<string, Sprite> = {
    sight: {
      kind: 'circle',
      x: treble.x + 2.5,
      y: treble.y + 1,
      r: 2.6,
      role: 'win',
      stroke: true,
    },
    d1: { kind: 'circle', ...treble, r: 1.3, role: 'text', hidden: true },
    d2: { kind: 'circle', ...double, r: 1.3, role: 'text', hidden: true },
    score: { kind: 'text', x: 105, y: 33, text: '100', size: 9, role: 'text' },
    shot: {
      kind: 'text',
      x: 15,
      y: 33,
      text: 'Game shot',
      size: 5,
      role: 'win',
      hidden: true,
    },
  }

  return {
    width: W,
    height: H,
    board,
    sprites,
    steps: [
      // The sight drifts onto the treble and the dart is released.
      { sight: treble },
      { d1: show, score: { text: '40' } },
      // Up to the double 20 for the finish.
      { sight: double },
      { d2: show, score: { text: '0', role: 'win' } },
      { shot: show },
    ],
  }
}
