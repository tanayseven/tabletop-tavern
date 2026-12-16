/**
 * The positions behind the design doc's test cases, each a list of holes
 * played in order from the opening with Player 1 (the bottom row) sowing
 * first. Holes are numbered as in `game.ts`: 0-5 the bottom row, 7-12 the top
 * row, both in sowing order. Replaying real moves, rather than writing counts
 * in, means every position is one the game can actually reach.
 */
export const CHAIN = [5, 11]
export const CAPTURE = [0, 10, 1]
export const LAND_OPP_EMPTY = [1, 10]
export const NO_CAPTURE = [5, 7]
export const SKIP_STORE = [2, 3, 11, 4, 9, 1]
export const LAP = [0, 7, 1, 3, 11, 5, 7, 1, 12, 1, 10, 0, 8]
export const END_OWN_ROW = [
  4, 7, 3, 8, 1, 7, 5, 11, 0, 5, 3, 2, 10, 3, 12, 1, 7, 3, 8, 4, 8,
]
export const END_BY_CAPTURE = [
  4, 11, 3, 10, 0, 2, 12, 1, 7, 4, 12, 9, 1, 11, 3, 7, 5, 10, 11, 7, 4, 12,
]
export const END_IN_STORE = [
  2, 4, 9, 3, 8, 0, 5, 9, 1, 4, 11, 5, 7, 2, 0, 8, 5, 4, 1, 10, 5, 2, 9, 3, 10,
  5, 4,
]
export const DRAW = [
  4, 10, 2, 5, 12, 3, 10, 2, 8, 4, 5, 11, 0, 10, 5, 7, 0, 10, 2, 9, 3, 10, 5,
  12, 1, 7, 4, 9, 0, 7,
]
export const EASY_CAPTURE = [4, 9, 7, 0, 10, 1]
export const MEDIUM_AVOIDS = [3, 7, 2, 4]
export const BUSY_MIDDLE = [0, 7, 1, 3, 11, 5, 7, 1, 12, 1, 10, 0]
