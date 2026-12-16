import { describe, expect, it } from 'vitest'
import { HOLES, holesFor, inRect, parOf } from './course'
import { inSand } from './physics'

describe('the course', () => {
  it('has nine holes, par 26, and a quick round of par 8', () => {
    expect(HOLES).toHaveLength(9)
    expect(parOf(holesFor('full'))).toBe(26)
    expect(parOf(holesFor('quick'))).toBe(8)
  })

  it('fits every hole in its square, tee and cup on the floor', () => {
    for (const hole of HOLES) {
      for (const at of [hole.tee, hole.cup]) {
        expect(hole.floor.some((poly) => inPolygon(at, poly))).toBe(true)
        expect(inSand(hole, at.x, at.y)).toBe(false)
        expect(hole.water.some((r) => inRect(at.x, at.y, r))).toBe(false)
      }
    }
  })

  it('rings the Sand Island green with sand, so the straight line in is not clear', () => {
    const hole = HOLES[6]
    expect(hole.name).toBe('Sand Island')
    const { tee, cup } = hole
    let sandy = 0
    for (let k = 0; k <= 100; k++) {
      const x = tee.x + ((cup.x - tee.x) * k) / 100
      const y = tee.y + ((cup.y - tee.y) * k) / 100
      if (inSand(hole, x, y)) sandy++
    }
    expect(sandy).toBeGreaterThan(10)
  })
})

function inPolygon(
  at: { x: number; y: number },
  poly: readonly { x: number; y: number }[],
): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (
      a.y > at.y !== b.y > at.y &&
      at.x < ((b.x - a.x) * (at.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside
    }
  }
  return inside
}
