/**
 * Positions from the design doc's test cases, each reached by replaying real
 * steps through the rules -- the same lists the doc's mockup loads, so a
 * failing test here and a mockup case describe the same board. A point name
 * places or removes, whichever the game is waiting for; a pair moves.
 */
export type Step = string | readonly [string, string]

/** Light has placed all nine; Dark has one left. */
// prettier-ignore
export const BASE: Step[] = [
  'f6', 'e3', 'c4', 'd6', 'g4', 'g1', 'd7', 'f4', 'a4',
  'a7', 'd3', 'c5', 'b6', 'a1', 'd5', 'b4', 'g7',
]

/** Placing over, nobody removed: Light to make the first move. */
export const BASE_DONE: Step[] = [...BASE, 'e5']

/** Dark is one placement from blocking Light in completely. */
// prettier-ignore
export const BLOCKED_AT_PLACING: Step[] = [
  'f4', 'd1', 'e4', 'a7', 'b6', 'f6', 'g7', 'g4', 'd6',
  'b4', 'e5', 'd2', 'b2', 'c5', 'd7', 'd5', 'f2',
]

/** Light holds a7 and d7, Dark d6 and b6; Light to place. */
export const MILL_ROW: Step[] = ['a7', 'b6', 'd7', 'd6']

/** Dark's bottom-row mill plus a loose f2; Light to place. */
export const PROTECTED_MILL: Step[] = [
  'a7',
  'a1',
  'b6',
  'd1',
  'c5',
  'g1',
  'c5',
  'd7',
  'f2',
]

/** Dark's only pieces are the bottom-row mill; Light to place. */
export const ALL_IN_MILLS: Step[] = ['a7', 'a1', 'd7', 'd1', 'b6', 'g1', 'b6']

/** Light to place a7, completing the top row and the left column at once. */
export const DOUBLE_MILL: Step[] = [
  'd7',
  'b6',
  'g7',
  'c5',
  'a4',
  'e3',
  'a1',
  'f2',
]

/**
 * Light has just closed c5-d5-e5 by moving c4 to c5 (taking a7), and Dark has
 * replied; Light to move, with that mill left standing.
 */
// prettier-ignore
export const BACK_IN: Step[] = [
  'b6', 'd7', 'f2', 'e3', 'd5', 'f4', 'g7', 'b4', 'd3',
  'd6', 'c4', 'b2', 'a1', 'g1', 'e5', 'e4', 'a4', 'a7',
  ['c4', 'c5'], 'a7', ['d7', 'a7'],
]

/** Then Light steps out of the mill and Dark replies: c4 to c5 closes it again. */
export const BACK_OUT: Step[] = [...BACK_IN, ['c5', 'c4'], ['a7', 'd7']]

/** Light is down to three pieces (f6 boxed in) and to move; Dark has more. */
// prettier-ignore
export const FLY: Step[] = [
  'a4', 'g1', 'd2', 'g4', 'g7', 'd5', 'a7', 'd7', 'd3', 'd6',
  'd3', 'e5', 'a1', 'f6', 'd1', 'e5', 'b6', 'e4', 'c3', 'f4', 'g7',
  ['c3', 'c4'], ['d7', 'g7'], 'c4', ['d2', 'b2'], ['g7', 'd7'], 'b6',
  ['b2', 'd2'], ['d7', 'g7'], 'a7',
]

/** Dark has three pieces; Light d3 to c3 closes a mill and wins. */
// prettier-ignore
export const KILL: Step[] = [
  'a1', 'd6', 'g7', 'b2', 'c3', 'e3', 'g1', 'f6', 'd1', 'd6',
  'a4', 'g4', 'e3', 'a7', 'c5', 'd6', 'c4', 'd6', 'e4', 'd2', 'd6',
  ['c3', 'd3'], 'd6', ['b2', 'b4'], ['d3', 'c3'], 'a7', ['e4', 'f4'],
  ['c3', 'd3'], 'f4', ['f6', 'b6'],
]

/** Light d3 and Dark e5 shuttle back and forth. */
// prettier-ignore
export const SHUTTLE: Step[] = [
  ['d3', 'd2'], ['e5', 'e4'], ['d2', 'd3'], ['e4', 'e5'],
  ['d3', 'd2'], ['e5', 'e4'], ['d2', 'd3'],
]

// prettier-ignore
const QUIET_PLACING: Step[] = [
  'd7', 'c5', 'b4', 'c3', 'e5', 'e4', 'g7', 'b2', 'a1',
  'a4', 'd1', 'g4', 'd3', 'd5', 'c4', 'b6', 'e3', 'd6',
]

const QUIET_MOVES =
  'd1-d2 d6-f6 d7-a7 g4-g1 a7-d7 a4-a7 g7-g4 g1-d1 g4-f4 d1-g1 ' +
  'd7-g7 b6-d6 g7-g4 d6-d7 g4-g7 d5-d6 f4-g4 d6-d5 d2-f2 d7-d6 ' +
  'b4-a4 g1-d1 f2-d2 d6-b6 g4-f4 b6-d6 d2-f2 b2-d2 g7-d7 d1-g1 ' +
  'd7-g7 d2-b2 d3-d2 g1-g4 a4-b4 a7-a4 a1-d1 d6-b6 d1-g1 f6-d6 ' +
  'g7-d7 a4-a7 f4-f6 e4-f4 d7-g7 d6-d7 e3-d3 a7-a4 d2-d1 d5-d6 ' +
  'd3-d2 a4-a7 e5-e4 d6-d5 b4-a4 b2-b4 d1-a1 d5-d6 a1-d1 b4-b2 ' +
  'd2-d3 b6-b4 d3-d2 c3-d3 c4-c3 d6-d5 e4-e3 d7-d6 e3-e4 d5-e5 ' +
  'g7-d7 g4-g7 c3-c4 d3-c3 e4-e3 g7-g4 d7-g7 e5-d5 g7-d7 b4-b6 ' +
  'c4-b4 c3-c4 e3-e4 d5-e5 d7-g7 c5-d5 e4-e3 d6-d7 f6-d6 f4-f6 ' +
  'd1-a1 f6-f4 d6-f6 d5-c5 d2-d3 c5-d5 f6-d6 f4-e4 d6-f6'

/** 99 moves without a removal and no position thrice; Dark to move. */
export const QUIET: Step[] = [
  ...QUIET_PLACING,
  ...QUIET_MOVES.split(' ').map((m) => m.split('-') as [string, string]),
]

/** Dark holds a1 and d1 with a piece to place: Easy closes the row. */
export const EASY_MILL: Step[] = ['b6', 'a1', 'f2', 'd1', 'c5']

/** Light holds a7 and d7: Easy, as Dark, blocks on g7. */
export const EASY_BLOCK: Step[] = ['a7', 'b2', 'd7']

/**
 * Dark on d7 plugs Light's d5-d6 line and Dark on b4 plugs a4-c4; Dark to
 * move. Medium must not pull either plug out.
 */
// prettier-ignore
export const PLUGGED: Step[] = [
  'd5', 'a1', 'f4', 'd1', 'g7', 'd3', 'd6', 'f2', 'd2',
  'b4', 'a4', 'e5', 'c4', 'c3', 'b6', 'd7', 'e3', 'c5',
  ['f4', 'e4'],
]
