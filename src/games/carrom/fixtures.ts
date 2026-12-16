import { BASE_Y, CENTRE, POCKETS, type Kind, type Seat } from './game'

/**
 * Fixed positions for the tests, the same ones the design doc's test cases
 * use, so a case there and a test here start from the same board.
 */

type Spec = readonly [Kind, number, number, number?, number?]

const PX = [270, 310, 350, 390, 430, 470]
const PY = [170, 210, 500, 540]

/**
 * Coins parked out of the way in two rows near the top and two near the
 * bottom, clear of every baseline and every test shot.
 */
export function parked(whites: number, blacks: number): Spec[] {
  const out: Spec[] = []
  for (let i = 0; i < whites; i++) {
    out.push(['W', PX[i % 6], PY[Math.floor(i / 6)]])
  }
  for (let i = 0; i < blacks; i++) {
    out.push(['B', PX[i % 6], PY[3 - Math.floor(i / 6)]])
  }
  return out
}

/** A point `dist` along the line from a baseline spot to a pocket. */
export function onLine(
  seat: Seat,
  x: number,
  pocket: number,
  dist: number,
): [number, number] {
  const [px, py] = POCKETS[pocket]
  const y = BASE_Y[seat]
  const length = Math.hypot(px - x, py - y)
  return [x + ((px - x) * dist) / length, y + ((py - y) * dist) / length]
}

export const TOP_LEFT = 0
export const TOP_RIGHT = 1
export const BOTTOM_RIGHT = 3

export const QUEEN_ON_SPOT: Spec = ['Q', CENTRE, CENTRE]

/** A white coin 300mm along the line from (200, bottom baseline) to the top-left pocket. */
export const LINED_UP = onLine(0, 200, TOP_LEFT, 300)
