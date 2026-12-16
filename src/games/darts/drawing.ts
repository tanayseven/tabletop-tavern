import { ORDER, RING, WEDGE_DEGREES, wedgeAngle } from './board'

/**
 * The board's static artwork as SVG path data, worked out once. Board units
 * throughout; the drawing flips y so that up on the board is up on screen.
 */

/** Half the drawn board, from the centre to the edge of the number ring. */
export const HALF = 225
/** The radius the numbers sit on, in the ring around the scoring area. */
export const NUMBER_RADIUS = 192
export const NUMBER_SIZE = 20

/** Which colour an area takes. Alternate wedges swap light and dark. */
export type Shade = 'single-dark' | 'single-light' | 'ring-a' | 'ring-b'

export interface Band {
  d: string
  shade: Shade
}

/** A board point on screen: y flipped. */
function screen(r: number, angle: number): string {
  const x = r * Math.sin(angle)
  const y = -r * Math.cos(angle)
  return `${x.toFixed(2)} ${y.toFixed(2)}`
}

/** An annular sector between radii r0 < r1, from angle a0 to a1 clockwise. */
export function sector(r0: number, r1: number, a0: number, a1: number): string {
  return [
    `M ${screen(r0, a0)}`,
    `L ${screen(r1, a0)}`,
    `A ${r1} ${r1} 0 0 1 ${screen(r1, a1)}`,
    `L ${screen(r0, a1)}`,
    `A ${r0} ${r0} 0 0 0 ${screen(r0, a0)}`,
    'Z',
  ].join(' ')
}

const HALF_WEDGE = ((WEDGE_DEGREES / 2) * Math.PI) / 180

/** Every coloured band of the twenty wedges: 80 sectors. */
export const BANDS: readonly Band[] = ORDER.flatMap((n, i) => {
  const mid = wedgeAngle(n)
  const a0 = mid - HALF_WEDGE
  const a1 = mid + HALF_WEDGE
  const even = i % 2 === 0
  const single: Shade = even ? 'single-dark' : 'single-light'
  const ring: Shade = even ? 'ring-a' : 'ring-b'
  return [
    { d: sector(RING.outerBull, RING.trebleIn, a0, a1), shade: single },
    { d: sector(RING.trebleIn, RING.trebleOut, a0, a1), shade: ring },
    { d: sector(RING.trebleOut, RING.doubleIn, a0, a1), shade: single },
    { d: sector(RING.doubleIn, RING.doubleOut, a0, a1), shade: ring },
  ]
})

export interface Label {
  n: number
  x: number
  y: number
}

/** The numbers around the edge, already in screen coordinates. */
export const LABELS: readonly Label[] = ORDER.map((n) => {
  const angle = wedgeAngle(n)
  return {
    n,
    x: NUMBER_RADIUS * Math.sin(angle),
    y: -NUMBER_RADIUS * Math.cos(angle),
  }
})
