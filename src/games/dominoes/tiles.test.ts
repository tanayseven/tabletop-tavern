import { describe, expect, it } from 'vitest'
import { parseTile, type Laid } from './game'
import {
  layout,
  LEAD_SLOT,
  pipCells,
  show,
  speak,
  TABLE_COLUMNS,
  TABLE_SLOTS,
} from './tiles'

function line(length: number): Laid[] {
  return Array.from({ length }, (_, i) => ({
    tile: parseTile(`${i % 7}-${Math.floor(i / 7)}`),
    left: i % 7,
    right: Math.floor(i / 7),
  }))
}

describe('naming tiles', () => {
  it('announces both numbers, or a double by name', () => {
    expect(speak(parseTile('6-4'))).toBe('six and four')
    expect(speak(parseTile('3-3'))).toBe('double three')
    expect(speak(parseTile('0-5'))).toBe('five and blank')
    expect(show(parseTile('4-6'))).toBe('6–4')
  })

  it('draws as many pips as the number', () => {
    for (let n = 0; n <= 6; n++) {
      expect(pipCells(n)).toHaveLength(n)
      expect(pipCells(n, true)).toHaveLength(n)
    }
  })
})

describe('the table', () => {
  it('has room for the whole set', () => {
    expect(TABLE_SLOTS).toBe(28)
  })

  it('keeps the lead in its slot as tiles are added at either end', () => {
    const leadAt = (laidLeft: number, length: number) =>
      layout(line(length), laidLeft)[laidLeft]
    const home = leadAt(0, 1)
    expect(leadAt(3, 6)).toEqual({ ...home, laid: line(6)[3] })
    expect(leadAt(LEAD_SLOT, 20)).toMatchObject({
      row: home.row,
      column: home.column,
    })
  })

  it('snakes, turning back at each edge', () => {
    const spots = layout(line(28), 0)
    // A full line fills every slot exactly once.
    expect(new Set(spots.map((s) => `${s.row},${s.column}`)).size).toBe(28)
    expect(spots[0]).toMatchObject({ row: 1, column: 1, reversed: false })
    expect(spots[TABLE_COLUMNS - 1]).toMatchObject({ row: 1, column: 7 })
    expect(spots[TABLE_COLUMNS]).toMatchObject({
      row: 2,
      column: 7,
      reversed: true,
    })
  })

  it('shifts the line only when one end runs out of room', () => {
    const spots = layout(line(20), 18) // 18 tiles left of the lead
    expect(spots[0]).toMatchObject({ row: 1, column: 1 })
    for (const spot of spots) {
      expect(spot.row).toBeGreaterThanOrEqual(1)
      expect(spot.row).toBeLessThanOrEqual(4)
    }
  })
})
