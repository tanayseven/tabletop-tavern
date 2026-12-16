import { describe, expect, it } from 'vitest'
import { HOME, LAST_TRACK, YARD } from './game'
import {
  BOARD_SIZE,
  CENTRE_ORIGIN,
  CENTRE_SPAN,
  HOME_COLUMNS,
  placeKey,
  placeOf,
  startOwner,
  TRACK,
  YARD_ORIGINS,
  YARD_SPAN,
  type Point,
} from './layout'

const key = (p: Point) => `${p.row},${p.column}`

function adjacent(a: Point, b: Point): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.column - b.column) === 1
}

/** Every cell covered by a rectangle of `span` squares from `origin`. */
function cells(origin: Point, span: number): string[] {
  const out: string[] = []
  for (let r = 0; r < span; r++) {
    for (let c = 0; c < span; c++) {
      out.push(key({ row: origin.row + r, column: origin.column + c }))
    }
  }
  return out
}

describe('the board layout', () => {
  it('has 52 distinct track squares, each next to the one before', () => {
    expect(TRACK).toHaveLength(52)
    expect(new Set(TRACK.map(key)).size).toBe(52)
    TRACK.forEach((point, i) => {
      const next = TRACK[(i + 1) % 52]
      // Diagonally where the track turns an inside corner of the plus, as on
      // a printed board; otherwise edge to edge.
      const step = Math.max(
        Math.abs(point.row - next.row),
        Math.abs(point.column - next.column),
      )
      expect(step).toBe(1)
    })
  })

  it('covers all 225 squares exactly once', () => {
    const all = [
      ...TRACK.map(key),
      ...HOME_COLUMNS.flat().map(key),
      ...YARD_ORIGINS.flatMap((origin) => cells(origin, YARD_SPAN)),
      ...cells(CENTRE_ORIGIN, CENTRE_SPAN),
    ]
    expect(all).toHaveLength(BOARD_SIZE * BOARD_SIZE)
    expect(new Set(all).size).toBe(BOARD_SIZE * BOARD_SIZE)
  })

  it('starts each home column beside the seat’s last track square', () => {
    for (const seat of [0, 1, 2, 3] as const) {
      const last = TRACK[(seat * 13 + LAST_TRACK) % 52]
      expect(adjacent(last, HOME_COLUMNS[seat][0])).toBe(true)
      // ...and runs up to the centre, one square at a time.
      HOME_COLUMNS[seat].slice(1).forEach((point, i) => {
        expect(adjacent(point, HOME_COLUMNS[seat][i])).toBe(true)
      })
    }
  })

  it('puts each start square just outside its own yard', () => {
    for (const seat of [0, 1, 2, 3] as const) {
      const start = TRACK[seat * 13]
      const yard = cells(YARD_ORIGINS[seat], YARD_SPAN)
      const touches = yard.some((cell) => {
        const [row, column] = cell.split(',').map(Number)
        return adjacent({ row, column }, start)
      })
      expect(touches).toBe(true)
      expect(startOwner(seat * 13)).toBe(seat)
    }
    expect(startOwner(8)).toBeNull()
  })
})

describe('placeOf', () => {
  it('names where each kind of token is drawn', () => {
    expect(placeOf(1, 2, YARD)).toEqual({ kind: 'yard', seat: 1, slot: 2 })
    expect(placeOf(1, 0, 0)).toEqual({ kind: 'track', square: 13 })
    expect(placeOf(3, 0, 52)).toEqual({ kind: 'column', seat: 3, step: 1 })
    expect(placeOf(2, 0, HOME)).toEqual({ kind: 'home', seat: 2 })
  })

  it('gives tokens of different seats on one square the same key', () => {
    expect(placeKey(placeOf(0, 0, 14))).toBe(placeKey(placeOf(2, 3, 40)))
  })
})
