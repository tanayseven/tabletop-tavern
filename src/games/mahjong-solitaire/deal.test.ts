import { describe, expect, it } from 'vitest'
import { deal, reshuffle, type Step } from './deal'
import { arrange } from './fixtures'
import {
  freePairs,
  geometryOf,
  isFree,
  LAYOUTS,
  placeAt,
  type Faces,
  type Geometry,
} from './layout'
import { matchKey, matches, type Face } from './tiles'
import { seededRng } from '../shared/random'

/**
 * Plays a winning order through the same freeness and matching rules a click
 * uses, failing on the first step that would be refused.
 */
function replay(geometry: Geometry, start: Faces, solution: readonly Step[]) {
  const faces = start.slice()
  for (const [a, b] of solution) {
    expect(isFree(geometry, faces, a)).toBe(true)
    expect(isFree(geometry, faces, b)).toBe(true)
    expect(matches(faces[a]!, faces[b]!)).toBe(true)
    faces[a] = null
    faces[b] = null
  }
  return faces
}

function counts(faces: Faces) {
  const out = new Map<string, number>()
  for (const face of faces) {
    if (face) out.set(matchKey(face), (out.get(matchKey(face)) ?? 0) + 1)
  }
  return out
}

describe('dealing', () => {
  it.each([
    ['teacup', 36],
    ['lantern', 72],
    ['pagoda', 144],
    ['fortress', 144],
  ] as const)('%s deals %i tiles in both deal types', (id, count) => {
    for (const type of ['winnable', 'random'] as const) {
      const dealt = deal(id, type, seededRng(7))
      expect(dealt.faces.filter((f) => f !== null)).toHaveLength(count)
    }
  })

  it('a full-size deal holds four of every ordinary tile and one of each flower and season', () => {
    for (const id of ['pagoda', 'fortress'] as const) {
      const faces = deal(id, 'random', seededRng(3)).faces
      const byFace = new Map<Face, number>()
      for (const f of faces) byFace.set(f!, (byFace.get(f!) ?? 0) + 1)
      expect(byFace.size).toBe(42)
      for (const [face, n] of byFace) {
        expect(n).toBe(face[0] === 'f' || face[0] === 's' ? 1 : 4)
      }
    }
  })

  it('a smaller deal holds an even number of every kind', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const n of counts(
        deal('teacup', 'random', seededRng(seed)).faces,
      ).values()) {
        expect(n % 2).toBe(0)
      }
    }
  })

  it('the same seed gives the same deal', () => {
    expect(deal('lantern', 'winnable', seededRng(42))).toEqual(
      deal('lantern', 'winnable', seededRng(42)),
    )
  })

  it.each(LAYOUTS.map((l) => l.id))(
    'every winnable %s deal can be cleared by its own winning order',
    (id) => {
      const geometry = geometryOf(id)
      for (let seed = 1; seed <= 30; seed++) {
        const dealt = deal(id, 'winnable', seededRng(seed))
        expect(dealt.fellBack).toBe(false)
        expect(dealt.solution).toHaveLength(geometry.size / 2)
        const end = replay(geometry, dealt.faces, dealt.solution!)
        expect(end.every((f) => f === null)).toBe(true)
      }
    },
  )

  it('a random deal can be impossible: the only two of a kind stacked', () => {
    // Every face on Teacup is a distinct pair except the two Red Dragons,
    // one resting directly on the other.
    const teacup = geometryOf('teacup')
    const top = placeAt(teacup, 2, 2, 2)
    const under = placeAt(teacup, 2, 2.5, 1)
    const faces = arrange('teacup', [
      { a: [2, 2, 2], b: [2, 2.5, 1], fa: 'dR' },
    ])
    expect(teacup.above[under]).toContain(top)
    // The lower one can only be freed by taking the upper one, and the upper
    // one can only be taken with the lower one: neither can ever go.
    const partners = faces.flatMap((f, i) =>
      i !== top && f && matches(f, faces[top]!) ? [i] : [],
    )
    expect(partners).toEqual([under])
    expect(isFree(teacup, faces, under)).toBe(false)
  })
})

describe('reshuffling', () => {
  it('rearranges the faces among the same places', () => {
    const geometry = geometryOf('teacup')
    const dealt = deal('teacup', 'random', seededRng(5))
    const faces = dealt.faces.slice()
    faces[0] = faces[1] = null
    const result = reshuffle(geometry, faces, 'random', seededRng(9))
    expect(result.faces.map((f) => f === null)).toEqual(
      faces.map((f) => f === null),
    )
    expect(counts(result.faces)).toEqual(counts(faces))
  })

  it('in a winnable deal, keeps what is left clearable', () => {
    const geometry = geometryOf('lantern')
    for (let seed = 1; seed <= 10; seed++) {
      const rng = seededRng(seed)
      const dealt = deal('lantern', 'winnable', rng)
      // Take off the first few pairs of the deal's own solution.
      const faces = replay(geometry, dealt.faces, dealt.solution!.slice(0, 6))
      const result = reshuffle(geometry, faces, 'winnable', rng)
      expect(result.guaranteed).toBe(true)
      const end = replay(geometry, result.faces, result.solution!)
      expect(end.every((f) => f === null)).toBe(true)
    }
  })

  it('treats a hole left in a row as a gap, not a place still to fill', () => {
    // Two tiles left on Teacup's top row with the places between them
    // already taken: both are free, so any reshuffle of them can be cleared.
    const geometry = geometryOf('teacup')
    const faces = Array<Face | null>(geometry.size).fill(null)
    faces[placeAt(geometry, 1, 0, 0)] = 'c1'
    faces[placeAt(geometry, 4, 0, 0)] = 'c1'
    const result = reshuffle(geometry, faces, 'winnable', seededRng(1))
    expect(result.guaranteed).toBe(true)
    const end = replay(geometry, result.faces, result.solution!)
    expect(end.every((f) => f === null)).toBe(true)
  })

  it('keeps a winnable deal clearable after tiles are taken from mid-row', () => {
    // Play a winnable deal by taking free pairs in a random order (not the
    // builder's own), which leaves holes inside rows, then shuffle.
    for (const id of ['teacup', 'lantern', 'pagoda'] as const) {
      const geometry = geometryOf(id)
      for (let seed = 1; seed <= 10; seed++) {
        const rng = seededRng(seed)
        let faces: Faces = deal(id, 'winnable', rng).faces
        for (let k = 0; k < geometry.size / 6; k++) {
          const pairs = freePairs(geometry, faces)
          if (pairs.length === 0) break
          const [a, b] = pairs[Math.floor(rng() * pairs.length)]
          const next = faces.slice()
          next[a] = next[b] = null
          faces = next
        }
        const result = reshuffle(geometry, faces, 'winnable', rng)
        expect(result.guaranteed).toBe(true)
        const end = replay(geometry, result.faces, result.solution!)
        expect(end.every((f) => f === null)).toBe(true)
      }
    }
  })

  it('admits it when the shape of what is left cannot be cleared', () => {
    const geometry = geometryOf('teacup')
    const faces = Array<Face | null>(geometry.size).fill(null)
    faces[placeAt(geometry, 2, 2, 2)] = 'c1'
    faces[placeAt(geometry, 2, 2.5, 1)] = 'c1'
    const result = reshuffle(geometry, faces, 'winnable', seededRng(1))
    expect(result.guaranteed).toBe(false)
    expect(freePairs(geometry, result.faces)).toEqual([])
  })
})
