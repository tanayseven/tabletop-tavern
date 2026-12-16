import { describe, expect, it } from 'vitest'
import {
  CENTRE,
  emptyGame,
  fromMoves,
  GUIDE_POINTS,
  linesThrough,
  parsePoint,
  play,
  pointName,
  POINT_COUNT,
  wouldWin,
  type Game,
} from './game'

/**
 * The fixtures are move lists in the doc's own notation, played through the
 * real rules from an empty board -- so every position here is one a game can
 * actually reach. Each is lifted from the doc's Testing section.
 */

/** Row 8, F to I for Black, with White's stones safely out of the way on 10. */
const ACROSS = 'F8 F10 G8 H10 H8 K10 I8 M10'

function names(indices: readonly number[]): string[] {
  return indices.map(pointName)
}

function winLine(game: Game): string[] {
  if (game.status.kind !== 'won') return []
  return names(game.status.line)
}

/**
 * Two fillings of the whole board, one character per point from the top-left
 * (`B`/`W`). The first has no line of five anywhere; in the second the black
 * stone on H8 completes F8 to J8.
 */
const DRAW_BOARD =
  'BWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWBBBWWBBWWBBWWBBWWWBBWWBBWWBBWWB'
const WIN_BOARD =
  'BWBBWWBBWWBBWWBWBWWBWWWWBWWBBWWWBBWWBBWWBBWWBBBWBWBWWBBWWBBWWWBBWWBBWWBBBWBBWBWBBWWBBWWBBWWWBBWWBWWBBBWWBBBWBWBBBBBWWBBWWWBBWWBBWWWBWWBBWWWBBWBBBWWBBBWBWBWWBBWWBWWWBBBWWWBWWWBWBBWWWWBBBWBBWWBBWWBBBWWBBWWBBWWBBWBBWBWWBBBWBBWWB'

/** Every stone of `board` except the point `leave`, alternating Black/White. */
function fillExcept(board: string, leave: string): string[] {
  const skip = parsePoint(leave)
  const blacks: string[] = []
  const whites: string[] = []
  for (let i = 0; i < POINT_COUNT; i++) {
    if (i === skip) continue
    ;(board[i] === 'B' ? blacks : whites).push(pointName(i))
  }
  const out: string[] = []
  for (let k = 0; k < whites.length; k++) out.push(blacks[k], whites[k])
  return out
}

describe('coordinates', () => {
  it('names the centre H8 and counts rows from the bottom', () => {
    expect(pointName(CENTRE)).toBe('H8')
    expect(pointName(0)).toBe('A15')
    expect(pointName(POINT_COUNT - 1)).toBe('O1')
  })

  it('round-trips every point', () => {
    for (let i = 0; i < POINT_COUNT; i++) {
      expect(parsePoint(pointName(i))).toBe(i)
    }
  })

  it('rejects names off the board', () => {
    expect(() => parsePoint('P1')).toThrow()
    expect(() => parsePoint('A0')).toThrow()
    expect(() => parsePoint('A16')).toThrow()
  })

  it('places the guide points at the centre and the four star points', () => {
    expect(names(GUIDE_POINTS).sort()).toEqual(
      ['D12', 'D4', 'H8', 'L12', 'L4'].sort(),
    )
  })
})

describe('placing stones and turn order', () => {
  it('starts empty with Black to move', () => {
    const game = emptyGame()
    expect(game.turn).toBe('black')
    expect(game.cells.every((c) => c === null)).toBe(true)
    expect(game.status.kind).toBe('in-progress')
  })

  it('strictly alternates turns', () => {
    let game = emptyGame()
    const seen: string[] = []
    for (const point of ['H8', 'I8', 'H9', 'I9']) {
      seen.push(game.turn)
      game = play(game, parsePoint(point))
    }
    expect(seen).toEqual(['black', 'white', 'black', 'white'])
    expect(game.cells[parsePoint('H8')]).toBe('black')
    expect(game.cells[parsePoint('I8')]).toBe('white')
  })

  it('records the last move', () => {
    expect(fromMoves('H8 I9').lastMove).toBe(parsePoint('I9'))
  })

  it('does nothing on an occupied point and keeps the turn', () => {
    const game = fromMoves('H8')
    expect(play(game, CENTRE)).toBe(game)
    expect(game.turn).toBe('white')
  })

  it('ignores points off the board', () => {
    const game = emptyGame()
    expect(play(game, -1)).toBe(game)
    expect(play(game, POINT_COUNT)).toBe(game)
  })

  it('accepts no more stones once the game has ended', () => {
    const game = fromMoves(`${ACROSS} J8`)
    expect(game.status.kind).toBe('won')
    expect(play(game, parsePoint('A1'))).toBe(game)
  })

  it('never mutates the game it was given', () => {
    const game = emptyGame()
    play(game, CENTRE)
    expect(game.cells[CENTRE]).toBeNull()
  })
})

describe('winning lines', () => {
  it('wins with five across', () => {
    const game = fromMoves(`${ACROSS} J8`)
    expect(game.status).toMatchObject({ kind: 'won', winner: 'black' })
    expect(winLine(game).sort()).toEqual(['F8', 'G8', 'H8', 'I8', 'J8'].sort())
  })

  it('wins with five down', () => {
    const game = fromMoves('H5 J5 H6 J7 H7 K9 H8 L10 H9')
    expect(winLine(game).sort()).toEqual(['H5', 'H6', 'H7', 'H8', 'H9'].sort())
  })

  it('wins with five on the falling diagonal', () => {
    const game = fromMoves('E11 B2 F10 D2 G9 F2 H8 K2 I7')
    expect(winLine(game).sort()).toEqual(
      ['E11', 'F10', 'G9', 'H8', 'I7'].sort(),
    )
  })

  it('wins with five on the rising diagonal', () => {
    const game = fromMoves('E5 B13 F6 D13 G7 F13 H8 K13 I9')
    expect(winLine(game).sort()).toEqual(['E5', 'F6', 'G7', 'H8', 'I9'].sort())
  })

  it('lets White win with five just as Black does', () => {
    const game = fromMoves('A1 H8 C1 H9 E1 H10 G1 H11 I1 H12')
    expect(game.status).toMatchObject({ kind: 'won', winner: 'white' })
    expect(winLine(game)).toHaveLength(5)
    expect(game.turn).toBe('white')
  })

  it('wins with six in a row and highlights all six', () => {
    // D8 E8 F8 _ H8 I8, then G8 joins them into six.
    const game = fromMoves('D8 D10 E8 F10 F8 H10 H8 J10 I8 L12 G8')
    expect(game.status).toMatchObject({ kind: 'won', winner: 'black' })
    expect(winLine(game).sort()).toEqual(
      ['D8', 'E8', 'F8', 'G8', 'H8', 'I8'].sort(),
    )
  })

  it('does not count four in a row', () => {
    const game = fromMoves('F8 F10 G8 H10 H8 K10 I8')
    expect(game.status.kind).toBe('in-progress')
  })

  it('does not count five stones with a gap among them', () => {
    // E8 F8 _ H8 I8 plus J8: five black stones in the row, broken at G8.
    const game = fromMoves('E8 E10 F8 G10 H8 J10 I8 L10 J8')
    expect(game.status.kind).toBe('in-progress')
  })

  it('counts a line touching the edge', () => {
    const game = fromMoves('A1 C3 A2 E5 A3 G7 A4 J9 A5')
    expect(winLine(game).sort()).toEqual(['A1', 'A2', 'A3', 'A4', 'A5'].sort())
  })

  it('does not wrap a row from the right-hand edge onto the next row', () => {
    // N8 O8 then A7 B7 C7 are consecutive indices, but not a line.
    const game = fromMoves('N8 H1 O8 J1 A7 L1 B7 N1 C7')
    expect(game.status.kind).toBe('in-progress')
  })

  it('does not wrap a diagonal off the edge either', () => {
    // M13 N12 O11 A9 B8 are each 16 indices apart -- the falling diagonal's
    // step -- but O11 is on the right-hand edge, so they are not a line.
    const game = fromMoves('M13 H1 N12 J1 O11 L1 A9 N1 B8')
    expect(game.status.kind).toBe('in-progress')
  })

  it('highlights both lines when one stone completes two at once', () => {
    // Black has G8-J8 across and K4-K7 down; K8 finishes both.
    const game = fromMoves(
      'G8 A1 H8 A3 I8 A5 J8 A7 K4 A9 K5 A11 K6 A13 K7 C1 K8',
    )
    expect(game.status.kind).toBe('won')
    expect(winLine(game).sort()).toEqual(
      ['G8', 'H8', 'I8', 'J8', 'K8', 'K4', 'K5', 'K6', 'K7'].sort(),
    )
  })
})

describe('draws', () => {
  it('is still in progress with one empty point and no line', () => {
    const game = fromMoves(fillExcept(DRAW_BOARD, 'I8'))
    expect(game.placed).toBe(POINT_COUNT - 1)
    expect(game.status.kind).toBe('in-progress')
    expect(game.turn).toBe('black')
  })

  it('is a draw when the last point is filled without a line', () => {
    const game = play(fromMoves(fillExcept(DRAW_BOARD, 'I8')), parsePoint('I8'))
    expect(game.status.kind).toBe('draw')
  })

  it('is a win, not a draw, when the last stone makes a line', () => {
    const before = fromMoves(fillExcept(WIN_BOARD, 'H8'))
    expect(before.status.kind).toBe('in-progress')
    const game = play(before, CENTRE)
    expect(game.placed).toBe(POINT_COUNT)
    expect(game.status).toMatchObject({ kind: 'won', winner: 'black' })
    expect(winLine(game)).toContain('H8')
  })
})

describe('line helpers', () => {
  it('finds nothing through an empty point', () => {
    expect(linesThrough(emptyGame().cells, CENTRE)).toEqual([])
  })

  it('wouldWin spots a five without changing the board', () => {
    const game = fromMoves('F8 F10 G8 H10 H8 K10 I8 M10')
    expect(wouldWin(game.cells, parsePoint('J8'), 'black')).toBe(true)
    expect(wouldWin(game.cells, parsePoint('E8'), 'black')).toBe(true)
    expect(wouldWin(game.cells, parsePoint('J8'), 'white')).toBe(false)
    expect(game.cells[parsePoint('J8')]).toBeNull()
  })

  it('wouldWin is false on an occupied point', () => {
    const game = fromMoves('H8')
    expect(wouldWin(game.cells, CENTRE, 'black')).toBe(false)
  })
})
