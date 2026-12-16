import { describe, expect, it } from 'vitest'
import {
  centre,
  chainAt,
  columnLetters,
  coordinate,
  count,
  emptyPoints,
  KOMI,
  lineFromEdge,
  parseCoordinate,
  placeStone,
  starPoints,
  type Point,
} from './board'
import { at, EVEN, replay } from './fixtures'

describe('coordinates', () => {
  it('letters 9x9 columns A to J without I, rows from 1 at the bottom', () => {
    expect(columnLetters(9)).toBe('ABCDEFGHJ')
    expect(coordinate(9, 0)).toBe('A9')
    expect(coordinate(9, 80)).toBe('J1')
    expect(coordinate(9, 72)).toBe('A1')
  })

  it('letters 13x13 columns A to N without I, centred on G7', () => {
    expect(columnLetters(13)).toBe('ABCDEFGHJKLMN')
    expect(columnLetters(13)).not.toContain('I')
    expect(coordinate(13, centre(13))).toBe('G7')
    expect(coordinate(13, 12)).toBe('N13')
    expect(coordinate(13, 156)).toBe('A1')
  })

  it('centres 9x9 on E5', () => {
    expect(coordinate(9, centre(9))).toBe('E5')
  })

  it('round-trips every point through its name', () => {
    for (const size of [9, 13] as const) {
      for (let i = 0; i < size * size; i++) {
        expect(parseCoordinate(size, coordinate(size, i))).toBe(i)
      }
    }
  })

  it('rejects names that are not on the board', () => {
    expect(parseCoordinate(9, 'I5')).toBe(-1)
    expect(parseCoordinate(9, 'K5')).toBe(-1)
    expect(parseCoordinate(9, 'A10')).toBe(-1)
    expect(parseCoordinate(9, 'A0')).toBe(-1)
  })

  it('puts five guide dots on each size, one of them the centre', () => {
    expect(starPoints(9).map((i) => coordinate(9, i))).toEqual([
      'C3',
      'G3',
      'C7',
      'G7',
      'E5',
    ])
    expect(starPoints(13)).toContain(centre(13))
    expect(starPoints(13)).toHaveLength(5)
  })

  it('counts lines in from the edge', () => {
    expect(lineFromEdge(9, at('A1'))).toBe(1)
    expect(lineFromEdge(9, at('C3'))).toBe(3)
    expect(lineFromEdge(9, at('E5'))).toBe(5)
  })
})

describe('liberties', () => {
  function lone(name: string): number {
    const points = emptyPoints(9)
    points[at(name)] = 'black'
    return chainAt(points, 9, at(name)).liberties.length
  }

  it('gives a lone stone four in the middle, three on the edge, two in the corner', () => {
    expect(lone('E5')).toBe(4)
    expect(lone('A5')).toBe(3)
    expect(lone('A1')).toBe(2)
    expect(lone('J9')).toBe(2)
  })

  it('joins stones along the lines but not diagonally', () => {
    const points = emptyPoints(9)
    for (const name of ['E5', 'E6', 'F6']) points[at(name)] = 'black'
    points[at('D4')] = 'black'
    expect(chainAt(points, 9, at('E5')).stones).toHaveLength(3)
  })
})

describe('placeStone', () => {
  it('refuses an occupied point', () => {
    const points: Point[] = emptyPoints(9)
    points[at('E5')] = 'white'
    expect(placeStone(points, 9, at('E5'), 'black')).toBe('occupied')
  })

  it('does not change the board it was given', () => {
    const points = emptyPoints(9)
    placeStone(points, 9, at('E5'), 'black')
    expect(points.every((p) => p === null)).toBe(true)
  })
})

describe('count', () => {
  it('scores stones plus surrounded points, with komi for White', () => {
    const game = replay(EVEN)
    const { black, white } = count(game.points, 9)
    // Nine stones and 27 points behind each wall; column E touches both.
    expect(black).toBe(36)
    expect(white).toBe(36 + KOMI)
  })

  it('gives empty points touching both colours to nobody', () => {
    const game = replay(EVEN)
    const { owner } = count(game.points, 9)
    for (let row = 1; row <= 9; row++) {
      expect(owner[at(`E${row}`)]).toBeNull()
      expect(owner[at(`A${row}`)]).toBe('black')
      expect(owner[at(`J${row}`)]).toBe('white')
    }
  })

  it('lifts dead stones and gives their points to the other side', () => {
    const game = replay(EVEN)
    const whiteWall = new Set(
      Array.from({ length: 9 }, (_, k) => at(`F${k + 1}`)),
    )
    const { black, white } = count(game.points, 9, whiteWall)
    // With F gone, Black's region reaches J with no White stone left.
    expect(black).toBe(81)
    expect(white).toBe(KOMI)
  })

  it('counts an empty board for nobody', () => {
    const { black, white } = count(emptyPoints(9), 9)
    expect(black).toBe(0)
    expect(white).toBe(KOMI)
  })
})
