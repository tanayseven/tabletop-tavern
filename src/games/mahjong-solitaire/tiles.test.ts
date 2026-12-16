import { describe, expect, it } from 'vitest'
import {
  faceInfo,
  fullSetPairs,
  matchKey,
  matches,
  ORDINARY,
  pairUp,
  type Face,
} from './tiles'

describe('the tile set', () => {
  it('has 34 ordinary faces: three suits of nine, four winds, three dragons', () => {
    expect(ORDINARY).toHaveLength(34)
    expect(new Set(ORDINARY).size).toBe(34)
  })

  it('holds four of every ordinary tile and one of each flower and season', () => {
    const faces = fullSetPairs().flat()
    expect(faces).toHaveLength(144)
    const counts = new Map<Face, number>()
    for (const face of faces) counts.set(face, (counts.get(face) ?? 0) + 1)
    for (const face of ORDINARY) expect(counts.get(face)).toBe(4)
    for (const face of ['f1', 'f2', 'f3', 'f4', 's1', 's2', 's3', 's4']) {
      expect(counts.get(face as Face)).toBe(1)
    }
  })

  it('makes 72 pairs, each of which matches', () => {
    const pairs = fullSetPairs()
    expect(pairs).toHaveLength(72)
    for (const [a, b] of pairs) expect(matches(a, b)).toBe(true)
  })
})

describe('matching', () => {
  it('matches identical tiles', () => {
    expect(matches('b5', 'b5')).toBe(true)
    expect(matches('wE', 'wE')).toBe(true)
    expect(matches('dG', 'dG')).toBe(true)
  })

  it('does not match tiles that differ', () => {
    expect(matches('b5', 'c5')).toBe(false)
    expect(matches('b5', 'b6')).toBe(false)
    expect(matches('wW', 'dW')).toBe(false)
  })

  it('matches any flower with any other flower', () => {
    expect(matches('f1', 'f4')).toBe(true)
    expect(matches('f2', 'f3')).toBe(true)
  })

  it('matches any season with any other season', () => {
    expect(matches('s1', 's3')).toBe(true)
  })

  it('never matches a flower with a season', () => {
    for (const f of ['f1', 'f2', 'f3', 'f4'] as const) {
      for (const s of ['s1', 's2', 's3', 's4'] as const) {
        expect(matches(f, s)).toBe(false)
      }
    }
  })

  it('pairs a mixed hand back up by match', () => {
    const pairs = pairUp(['f1', 'c3', 's2', 'f4', 'c3', 's1'])
    expect(pairs).toHaveLength(3)
    for (const [a, b] of pairs) expect(matchKey(a)).toBe(matchKey(b))
  })
})

describe('faces in words', () => {
  it('names every face and gives it a word, not just a colour', () => {
    for (const face of fullSetPairs().flat()) {
      const info = faceInfo(face)
      expect(info.name).not.toBe('')
      expect(info.top).not.toBe('')
      expect(info.sub).not.toBe('')
    }
  })

  it('reads suits, honours and bonus tiles aloud', () => {
    expect(faceInfo('b5').name).toBe('5 of Bamboo')
    expect(faceInfo('c1').sub).toBe('dots')
    expect(faceInfo('k9').sub).toBe('chars')
    expect(faceInfo('wN').name).toBe('North Wind')
    expect(faceInfo('dR').name).toBe('Red Dragon')
    expect(faceInfo('f2').name).toBe('Orchid (flower)')
    expect(faceInfo('s4').name).toBe('Winter (season)')
  })
})
