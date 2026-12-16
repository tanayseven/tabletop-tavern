import {
  ALL_SEATS,
  FIRST_HOME_COLUMN,
  HOME,
  LAST_TRACK,
  trackSquare,
  YARD,
  type Seat,
} from './game'

/**
 * Where everything sits on the 15-by-15 board. Kept apart from the rules,
 * which only ever speak of progress and track squares, so that the board could
 * be redrawn without a rule changing.
 *
 * Rows and columns count from 0 at the top-left. Ruby's yard is top-left and
 * the seats run clockwise from there: Jade top-right, Amber bottom-right,
 * Umber bottom-left.
 */

export const BOARD_SIZE = 15
export const YARD_SPAN = 6
export const CENTRE_SPAN = 3

export interface Point {
  readonly row: number
  readonly column: number
}

/** The 52 track squares in order, clockwise from Ruby's start square. */
export const TRACK: readonly Point[] = (() => {
  const points: Point[] = []
  const run = (
    row: number,
    column: number,
    dRow: number,
    dColumn: number,
    length: number,
  ) => {
    for (let i = 0; i < length; i++) {
      points.push({ row: row + dRow * i, column: column + dColumn * i })
    }
  }
  run(6, 1, 0, 1, 5) // Ruby's arm, heading right
  run(5, 6, -1, 0, 6) // up the left side of the top arm
  run(0, 7, 0, 0, 1)
  run(0, 8, 1, 0, 6) // down the right side of the top arm
  run(6, 9, 0, 1, 6) // Jade's side, heading right
  run(7, 14, 0, 0, 1)
  run(8, 14, 0, -1, 6) // back along the bottom of the right arm
  run(9, 8, 1, 0, 6) // down the bottom arm
  run(14, 7, 0, 0, 1)
  run(14, 6, -1, 0, 6) // up the left side of the bottom arm
  run(8, 5, 0, -1, 6) // along the bottom of the left arm
  run(7, 0, 0, 0, 1)
  run(6, 0, 0, 0, 1)
  return points
})()

/** Each seat's five home-column squares, from the track towards the centre. */
export const HOME_COLUMNS: readonly (readonly Point[])[] = [
  [1, 2, 3, 4, 5].map((column) => ({ row: 7, column })),
  [1, 2, 3, 4, 5].map((row) => ({ row, column: 7 })),
  [13, 12, 11, 10, 9].map((column) => ({ row: 7, column })),
  [13, 12, 11, 10, 9].map((row) => ({ row, column: 7 })),
]

/** The top-left corner of each seat's 6-by-6 yard. */
export const YARD_ORIGINS: readonly Point[] = [
  { row: 0, column: 0 },
  { row: 0, column: 9 },
  { row: 9, column: 9 },
  { row: 9, column: 0 },
]

export const CENTRE_ORIGIN: Point = { row: 6, column: 6 }

/**
 * Where a token is drawn. Yard and home tokens have no square of their own:
 * yard tokens sit in their slot in the yard, and home tokens are counted in
 * the centre rather than drawn.
 */
export type Place =
  | { readonly kind: 'yard'; readonly seat: Seat; readonly slot: number }
  | { readonly kind: 'track'; readonly square: number }
  | { readonly kind: 'column'; readonly seat: Seat; readonly step: number }
  | { readonly kind: 'home'; readonly seat: Seat }

export function placeOf(seat: Seat, token: number, progress: number): Place {
  if (progress === YARD) return { kind: 'yard', seat, slot: token }
  if (progress === HOME) return { kind: 'home', seat }
  if (progress > LAST_TRACK) {
    return { kind: 'column', seat, step: progress - FIRST_HOME_COLUMN }
  }
  return { kind: 'track', square: trackSquare(seat, progress)! }
}

/** A string key per place, for grouping the tokens that share one. */
export function placeKey(place: Place): string {
  switch (place.kind) {
    case 'yard':
      return `yard:${place.seat}:${place.slot}`
    case 'track':
      return `track:${place.square}`
    case 'column':
      return `column:${place.seat}:${place.step}`
    case 'home':
      return `home:${place.seat}`
  }
}

/** The start square's owner, if `square` is one. */
export function startOwner(square: number): Seat | null {
  return ALL_SEATS.find((seat) => trackSquare(seat, 0) === square) ?? null
}
