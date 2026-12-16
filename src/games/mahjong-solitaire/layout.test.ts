import { describe, expect, it } from 'vitest'
import { arrange, type Place } from './fixtures'
import {
  blockReason,
  freePairs,
  geometryOf,
  isFree,
  LAYOUTS,
  placeAt,
  type Faces,
} from './layout'

/** Teacup is small enough to reason about by hand. */
const teacup = geometryOf('teacup')
const at = (...p: Place) => placeAt(teacup, ...p)
const full = () => arrange('teacup')
const reason = (faces: Faces, i: number) =>
  blockReason(teacup, i, (j) => faces[j] !== null)

describe('layouts', () => {
  it.each([
    ['teacup', 36],
    ['lantern', 72],
    ['pagoda', 144],
    ['fortress', 144],
  ] as const)('%s has %i places', (id, count) => {
    expect(geometryOf(id).size).toBe(count)
  })

  it.each(LAYOUTS.map((l) => l.id))(
    '%s never puts a tile over nothing',
    (id) => {
      const g = geometryOf(id)
      g.positions.forEach((p, i) => {
        if (p.z > 0) expect(g.below[i].length).toBeGreaterThan(0)
      })
    },
  )

  it.each(LAYOUTS.map((l) => l.id))('%s is taller than wide', (id) => {
    const g = geometryOf(id)
    // A tile is 3 wide by 4 tall; width and height are in half tiles.
    expect(g.height * 4).toBeGreaterThan(g.width * 3)
  })

  it('draws upper layers after lower ones', () => {
    for (const { id } of LAYOUTS) {
      const zs = geometryOf(id).positions.map((p) => p.z)
      expect(zs).toEqual([...zs].sort((a, b) => a - b))
    }
  })
})

describe('free and blocked tiles', () => {
  it('a tile with nothing on top and one open side is free', () => {
    const faces = full()
    // The left end of the middle row of the bottom layer.
    expect(reason(faces, at(0, 2, 0))).toBeNull()
    expect(isFree(teacup, faces, at(0, 2, 0))).toBe(true)
  })

  it('a tile touched on both left and right is blocked', () => {
    const faces = full()
    // Top row, second tile: nothing above it, neighbours on both sides.
    expect(reason(faces, at(2, 0, 0))).toBe('sides')
    expect(isFree(teacup, faces, at(2, 0, 0))).toBe(false)
  })

  it('touching the top or bottom edge does not block', () => {
    const faces = full()
    // (0, 2) has tiles directly above and below it in its column.
    expect(faces[at(0, 1, 0)]).not.toBeNull()
    expect(faces[at(0, 3, 0)]).not.toBeNull()
    expect(isFree(teacup, faces, at(0, 2, 0))).toBe(true)
  })

  it('a tile with a tile on top is blocked even with an open side', () => {
    const faces = full()
    // Open its left side; the second layer still half-covers it.
    faces[at(0, 1, 0)] = null
    expect(reason(faces, at(1, 1, 0))).toBe('top')
  })

  it('a tile half-covered from above is still blocked', () => {
    const faces = full()
    // The second layer sits half a tile down, straddling two rows.
    const upper = teacup.positions[at(1, 1.5, 1)]
    const lower = teacup.positions[at(1, 1, 0)]
    expect(Math.abs(upper.y - lower.y)).toBe(1)
    expect(teacup.above[at(1, 1, 0)]).toContain(at(1, 1.5, 1))
    expect(isFree(teacup, faces, at(1, 1, 0))).toBe(false)
  })

  it('removing the tile on top frees the one beneath', () => {
    const faces = full()
    faces[at(0, 1, 0)] = null
    expect(isFree(teacup, faces, at(1, 1, 0))).toBe(false)
    faces[at(1, 1.5, 1)] = null
    expect(isFree(teacup, faces, at(1, 1, 0))).toBe(true)
  })

  it('a taken tile is never free', () => {
    const faces = full()
    faces[at(0, 2, 0)] = null
    expect(isFree(teacup, faces, at(0, 2, 0))).toBe(false)
  })
})

describe('free pairs', () => {
  it('lists only matching pairs of free tiles', () => {
    const faces = arrange('teacup', [
      { a: [0, 2, 0], b: [5, 2, 0], fa: 'b5' },
      // Identical, but one of the two is blocked.
      { a: [0, 3, 0], b: [2, 2, 0], fa: 'k7' },
    ])
    const pairs = freePairs(teacup, faces)
    expect(pairs).toContainEqual([at(0, 2, 0), at(5, 2, 0)])
    expect(pairs.some(([a, b]) => a === at(2, 2, 0) || b === at(2, 2, 0))).toBe(
      false,
    )
  })

  it('finds nothing in a stranded arrangement', () => {
    expect(freePairs(teacup, arrange('teacup', [], 'stuck'))).toEqual([])
  })
})
