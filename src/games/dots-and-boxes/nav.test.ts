import { describe, expect, it } from 'vitest'
import { horizontal, vertical } from './game'
import { neighbour, readingOrder } from './nav'

describe('keyboard movement between lines', () => {
  it('visits every line exactly once in reading order', () => {
    for (const size of [3, 4, 5] as const) {
      const order = readingOrder(size)
      expect(new Set(order).size).toBe(2 * size * (size + 1))
    }
  })

  it('steps along a row of horizontal lines with Left and Right', () => {
    const a1b1 = horizontal(3, 0, 0)
    expect(neighbour(3, a1b1, 'ArrowRight')).toBe(horizontal(3, 0, 1))
    expect(neighbour(3, horizontal(3, 0, 1), 'ArrowLeft')).toBe(a1b1)
  })

  it('wraps from the end of a horizontal row onto the vertical row below', () => {
    expect(neighbour(3, horizontal(3, 0, 2), 'ArrowRight')).toBe(
      vertical(3, 0, 0),
    )
    expect(neighbour(3, vertical(3, 0, 0), 'ArrowLeft')).toBe(
      horizontal(3, 0, 2),
    )
  })

  it('moves straight up and down to the next line of the same direction', () => {
    expect(neighbour(3, horizontal(3, 0, 1), 'ArrowDown')).toBe(
      horizontal(3, 1, 1),
    )
    expect(neighbour(3, vertical(3, 1, 2), 'ArrowUp')).toBe(vertical(3, 0, 2))
  })

  it('stays put at the edges', () => {
    expect(neighbour(3, horizontal(3, 0, 0), 'ArrowLeft')).toBe(
      horizontal(3, 0, 0),
    )
    expect(neighbour(3, horizontal(3, 0, 0), 'ArrowUp')).toBe(
      horizontal(3, 0, 0),
    )
    expect(neighbour(3, horizontal(3, 3, 2), 'ArrowRight')).toBe(
      horizontal(3, 3, 2),
    )
    expect(neighbour(3, horizontal(3, 3, 2), 'ArrowDown')).toBe(
      horizontal(3, 3, 2),
    )
  })
})
