import { geometryOf, isFree, placeAt, type LayoutId } from './layout'
import { matchKey, ORDINARY, type Face } from './tiles'

/**
 * Prepared arrangements for the tests, in the doc's own terms: a few named
 * pairs at named places (whole-tile x, y and layer, rows counted from the top
 * of the bottom layer), and every other place filled with pairs of faces that
 * appear nowhere else. Any arrangement is a possible Random deal, so each of
 * these could come up in play.
 */

export type Place = readonly [x: number, y: number, z: number]

export interface NamedPair {
  readonly a: Place
  readonly b: Place
  readonly fa: Face
  /** Defaults to `fa`. */
  readonly fb?: Face
}

/**
 * `order` pairs the remaining places in place order; `stuck` pairs every free
 * place with a blocked one, so no free pair exists anywhere on the table.
 */
export function arrange(
  layout: LayoutId,
  named: readonly NamedPair[] = [],
  fill: 'order' | 'stuck' = 'order',
): (Face | null)[] {
  const geometry = geometryOf(layout)
  const faces = Array<Face | null>(geometry.size).fill(null)
  const used = new Set<string>()
  const place = (p: Place) => {
    const i = placeAt(geometry, ...p)
    if (i < 0) throw new Error(`no place at ${p.join(', ')} in ${layout}`)
    return i
  }
  for (const { a, b, fa, fb } of named) {
    faces[place(a)] = fa
    faces[place(b)] = fb ?? fa
    used.add(matchKey(fa))
  }

  const filler = ORDINARY.filter((face) => !used.has(face))
  const rest = faces.flatMap((face, i) => (face === null ? [i] : []))
  if (rest.length / 2 > filler.length) {
    throw new Error(`not enough distinct faces to fill ${layout}`)
  }

  let order = rest
  if (fill === 'stuck') {
    // Freeness is judged on the full table, which is what the player sees.
    const full = Array<Face | null>(geometry.size).fill('c1')
    const free = rest.filter((i) => isFree(geometry, full, i))
    const blocked = rest.filter((i) => !isFree(geometry, full, i))
    if (blocked.length < free.length) {
      throw new Error(`too few blocked places to strand every free one`)
    }
    order = [
      ...free.flatMap((i, k) => [i, blocked[k]]),
      ...blocked.slice(free.length),
    ]
  }
  for (let k = 0; k < order.length; k += 2) {
    faces[order[k]] = filler[k / 2]
    faces[order[k + 1]] = filler[k / 2]
  }
  return faces
}

/** A small seeded generator (mulberry32), so a seed always gives one deal. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
