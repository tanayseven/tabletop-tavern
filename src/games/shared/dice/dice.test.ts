import { describe, expect, it } from 'vitest'
import { isFace, orientation, PIP_LAYOUT, randomFace, type Face } from './dice'

const FACES: Face[] = [1, 2, 3, 4, 5, 6]

describe('dice', () => {
  it('has as many pips as the face says', () => {
    for (const face of FACES) expect(PIP_LAYOUT[face]).toHaveLength(face)
  })

  it('never shows a face beside its opposite, or twice', () => {
    for (const front of FACES) {
      const { top, right } = orientation(front)
      const shown = [front, top, right]
      expect(new Set(shown).size).toBe(3)
      for (const a of shown) for (const b of shown) expect(a + b).not.toBe(7)
    }
  })

  it('is always the same die: 1, 2 and 3 meet in the same order', () => {
    // Front 1 shows 2 on top and 3 on the right; turning the die keeps that
    // corner's order, so front 2 (top 1) puts the third face, 4, on the right.
    expect(orientation(1)).toEqual({ top: 2, right: 3 })
    expect(orientation(2)).toEqual({ top: 1, right: 4 })
    expect(orientation(6)).toEqual({ top: 2, right: 4 })
  })

  it('rolls only real faces', () => {
    for (let i = 0; i < 100; i++) expect(isFace(randomFace())).toBe(true)
    expect(randomFace(() => 0)).toBe(1)
    expect(randomFace(() => 0.999)).toBe(6)
    expect(isFace(0)).toBe(false)
    expect(isFace(3.5)).toBe(false)
  })
})
