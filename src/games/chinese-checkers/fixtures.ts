import {
  gameOf,
  HOLE_COUNT,
  holeAt,
  HOLES,
  HOME,
  type Game,
  type Hole,
  type Side,
} from './game'

/**
 * Test positions, shared by the rules, computer and component tests. Each one
 * is a case from the design doc's Testing section, set up exactly as that
 * page's mockup sets it up, so the doc and the tests describe the same boards.
 *
 * Holes are written "row-hole", both 1-based from the top-left, as they are
 * named on screen: "9-5" is the centre of the star.
 */

/** The hole named `"row-hole"`. Throws on a hole the star doesn't have. */
export function at(label: string): number {
  const [row, hole] = label.split('-').map(Number)
  const index = holeAt(row, hole)
  if (index < 0) throw new Error(`No hole ${label}`)
  return index
}

export function label(index: number): string {
  return `${HOLES[index].row}-${HOLES[index].hole}`
}

/** A side's home point as labels, less any listed. */
export function home(side: Side, drop: readonly string[] = []): string[] {
  return HOME[side].map(label).filter((l) => !drop.includes(l))
}

/** A game with exactly these pegs on the board, `turn` to move. */
export function layout(
  bottom: readonly string[],
  top: readonly string[],
  turn: Side = 'bottom',
): Game {
  const pegs = Array<Hole>(HOLE_COUNT).fill(null)
  for (const [side, labels] of [
    ['bottom', bottom],
    ['top', top],
  ] as const) {
    for (const l of labels) {
      const i = at(l)
      if (pegs[i] !== null) throw new Error(`Two pegs on ${l}`)
      pegs[i] = side
    }
  }
  return gameOf({ pegs, turn })
}

const TOP_BUT_4_4 = [
  '1-1',
  '2-1',
  '2-2',
  '3-1',
  '3-2',
  '3-3',
  '4-1',
  '4-2',
  '4-3',
]
const MIDDLE_TEN = [
  '11-4',
  '11-5',
  '11-6',
  '11-7',
  '11-8',
  '12-5',
  '12-6',
  '12-7',
  '12-8',
  '13-7',
]

/** Nine bottom pegs in their target; 5-8 to 4-4 fills it. */
export const oneFromWin = () =>
  layout([...TOP_BUT_4_4, '5-8'], MIDDLE_TEN, 'bottom')

/** A lone bottom peg in the very centre, all six neighbours empty. */
export const stepSix = () =>
  layout([...home('bottom', ['14-4']), '9-5'], home('top'))

/** 9-5 has its own peg on its right (9-6) and a top peg on its left (9-4). */
export const jumpBoth = () =>
  layout(
    [...home('bottom', ['14-4', '14-3']), '9-5', '9-6'],
    [...home('top', ['4-4']), '9-4'],
  )

/** 11-7 can chain three jumps to 5-11, in the right-hand side point. */
export const chain = () =>
  layout(
    [...home('bottom', ['14-4', '14-3', '14-2']), '11-7', '10-7', '9-6'],
    [...home('top', ['4-4', '4-3']), '8-8', '6-10'],
  )

/**
 * Two top pegs never left the tip of their home; bottom has eight in the
 * target and 5-8 to 4-4 fills the rest.
 */
export const blockedTarget = () =>
  layout(
    ['2-2', '3-1', '3-2', '3-3', '4-1', '4-2', '4-3', '5-8', '9-5', '10-5'],
    ['1-1', '2-1', ...MIDDLE_TEN.slice(0, 8)],
  )

/**
 * Nine top pegs sit in bottom's home; bottom stepping 13-5 back to 14-1 fills
 * the last hole of top's target.
 */
export const ownGoal = () =>
  layout(
    ['13-5', '5-5', '5-6', '5-7', '5-8', '5-9', '6-5', '6-6', '6-7', '6-8'],
    [...home('bottom', ['14-1']), '7-5'],
  )

/** Top to move: 7-5 can jump down a ladder of three to 13-9. */
export const ladder = () =>
  layout(
    [...home('bottom', ['14-4', '14-3', '14-2']), '8-5', '10-6', '12-8'],
    [...home('top', ['4-4']), '7-5'],
    'top',
  )

/** Top to move, one step (13-9 to 14-4) from filling its target. */
export const topOneFromWin = () =>
  layout(
    ['5-5', '5-6', '5-7', '6-5', '6-6', '6-7', '7-4', '7-5', '7-6', '8-5'],
    [...home('bottom', ['14-4']), '13-9'],
    'top',
  )
