import { describe, expect, it } from 'vitest'
import {
  clampAim,
  hitAt,
  numberAt,
  ORDER,
  RING,
  TARGETS,
  targetName,
  targetPoint,
  WEDGE_DEGREES,
} from './board'

/** A point at radius `r`, `degrees` clockwise from the top. */
function polar(r: number, degrees: number) {
  const a = (degrees * Math.PI) / 180
  return { x: r * Math.sin(a), y: r * Math.cos(a) }
}

describe('scoring the board', () => {
  it('scores 50 for the bull, and counts it as a double', () => {
    expect(hitAt({ x: 0, y: 0 })).toMatchObject({ value: 50, double: true })
    expect(hitAt({ x: 0, y: 0 }).label).toBe('Bull')
  })

  it('scores 25 for the outer bull, which is not a double', () => {
    const hit = hitAt({ x: 0, y: 10 })
    expect(hit).toMatchObject({ label: 'Outer bull', value: 25, double: false })
  })

  it('scores 60 for treble 20', () => {
    expect(hitAt(polar(103, 0))).toMatchObject({
      label: 'Treble 20',
      value: 60,
      double: false,
    })
  })

  it('scores 40 for double 20', () => {
    expect(hitAt(polar(166, 0))).toMatchObject({
      label: 'Double 20',
      value: 40,
      double: true,
    })
  })

  it('scores face value in both single areas', () => {
    expect(hitAt(polar(50, 0))).toMatchObject({ label: 'Single 20', value: 20 })
    expect(hitAt(polar(130, 0))).toMatchObject({
      label: 'Single 20',
      value: 20,
    })
  })

  it('runs the numbers 20, 1, 18 … 12, 5 clockwise from the top', () => {
    const found = Array.from({ length: 20 }, (_, i) =>
      numberAt(
        polar(130, i * WEDGE_DEGREES).x,
        polar(130, i * WEDGE_DEGREES).y,
      ),
    )
    expect(found).toEqual([
      20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
    ])
    expect(found).toEqual(ORDER)
  })

  it('scores nothing off the board', () => {
    expect(hitAt(polar(171, 0))).toMatchObject({ label: 'Miss', value: 0 })
    expect(hitAt(polar(210, 90))).toMatchObject({ area: 'miss', value: 0 })
  })

  it('counts a dart exactly on a circular wire for the inner area', () => {
    expect(hitAt(polar(RING.trebleIn, 0)).label).toBe('Single 20')
    expect(hitAt(polar(RING.trebleOut, 0)).label).toBe('Treble 20')
    expect(hitAt(polar(RING.doubleIn, 0)).label).toBe('Single 20')
    expect(hitAt(polar(RING.doubleOut, 0)).label).toBe('Double 20')
    expect(hitAt({ x: 0, y: RING.bull }).label).toBe('Bull')
    expect(hitAt({ x: 0, y: RING.outerBull }).label).toBe('Outer bull')
  })

  it('counts a dart exactly on a straight wire for the next number clockwise', () => {
    // The wire between 20 and 1 is 9 degrees clockwise of the top.
    expect(hitAt(polar(130, 9)).label).toBe('Single 1')
    // And the one between 5 and 20, 9 degrees anticlockwise, belongs to 20.
    expect(hitAt(polar(130, -9)).label).toBe('Single 20')
  })
})

describe('targets', () => {
  it('puts each target point inside its own area', () => {
    for (const id of TARGETS) {
      const hit = hitAt(targetPoint(id))
      const expected =
        id === 'bull' ? 'Bull' : id === 'outer-bull' ? 'Outer bull' : null
      if (expected) {
        expect(hit.label).toBe(expected)
      } else {
        // Outer and inner singles share the label "Single n".
        expect(hit.label).toBe(targetName(id).replace('Outer single', 'Single'))
      }
    }
  })

  it('lists the bulls and four areas of each number', () => {
    expect(TARGETS).toHaveLength(2 + 20 * 4)
    expect(TARGETS.slice(0, 4)).toEqual(['bull', 'outer-bull', 'T20', 'D20'])
  })

  it('keeps the aim on the drawn board', () => {
    const far = clampAim({ x: 0, y: 1000 })
    expect(far.y).toBeCloseTo(215)
    expect(clampAim({ x: 3, y: 4 })).toEqual({ x: 3, y: 4 })
  })
})
