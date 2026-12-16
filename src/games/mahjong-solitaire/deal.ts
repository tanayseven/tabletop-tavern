import type { Rng } from '../shared/difficulty'
import { blockReason, geometryOf, type Geometry, type LayoutId } from './layout'
import { fullSetPairs, pairUp, type Face, type Pair } from './tiles'

/**
 * Dealing and reshuffling.
 *
 * A Winnable arrangement is built backwards: the table is filled pair by pair,
 * each pair going onto two places that would both be free if only the tiles
 * placed so far (and these two) were on it. Taking the pairs off in the
 * reverse order then always works, because at each step the table is exactly
 * what it was when that pair went down.
 *
 * A Random arrangement is a plain shuffle and may not be clearable.
 */

export type DealType = 'winnable' | 'random'

/** A pair of places to take off together, as the builder found them. */
export type Step = readonly [number, number]

/** How many fresh attempts the Winnable builder gets before giving up. */
const ATTEMPTS = 60

/** Fisher-Yates on a copy, so callers' arrays are never touched. */
export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Fills `slots` with `pairs` so the table can be cleared, or returns `null` if
 * every attempt dead-ended. Work is bounded: at most `ATTEMPTS` passes, each
 * one a single sweep over the pairs.
 *
 * The returned solution is in the order to play it, first pair first.
 */
export function buildWinnable(
  geometry: Geometry,
  slots: readonly number[],
  pairs: readonly Pair[],
  rng: Rng,
): { faces: (Face | null)[]; solution: Step[] } | null {
  const inSet = Array<boolean>(geometry.size).fill(false)
  for (const s of slots) inSet[s] = true

  // The stretches of each row that are to be filled. A place already taken
  // off (not in `slots`) is a real gap, so it splits a row in two: the tiles
  // either side of it are independent, and each stretch must only be kept
  // unbroken on its own.
  const stretchOf = Array<number>(geometry.size).fill(-1)
  const stretches: number[][] = []
  for (const run of geometry.runs) {
    let current: number[] | null = null
    for (const p of run) {
      if (!inSet[p]) {
        current = null
        continue
      }
      if (!current) {
        current = []
        stretches.push(current)
      }
      stretchOf[p] = stretches.length - 1
      current.push(p)
    }
  }

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const placed = Array<boolean>(geometry.size).fill(false)
    const faces = Array<Face | null>(geometry.size).fill(null)
    const order: Step[] = []
    const present = (j: number) => placed[j]
    const free = (i: number) => blockReason(geometry, i, present) === null

    // A gap left inside a row could never be filled -- its last tile would be
    // shut in on both sides -- so a row is always built as one unbroken
    // stretch, growing outwards from wherever it started.
    const unbroken = (i: number) => {
      const run = stretches[stretchOf[i]]
      let first = -1
      let last = -1
      let count = 0
      run.forEach((p, k) => {
        if (!placed[p]) return
        if (first < 0) first = k
        last = k
        count++
      })
      return count === 0 || last - first + 1 === count
    }
    const fits = (p: number) => free(p) && unbroken(p)

    let failed = false
    for (const [fa, fb] of shuffled(pairs, rng)) {
      // Only places whose supports are already down; a tile never hangs
      // over nothing, even for a moment.
      const ready = slots.filter(
        (p) =>
          !placed[p] && geometry.below[p].every((q) => !inSet[q] || placed[q]),
      )
      const singles = shuffled(
        ready.filter((p) => {
          placed[p] = true
          const ok = fits(p)
          placed[p] = false
          return ok
        }),
        rng,
      )

      let found: Step | null = null
      for (const a of singles) {
        placed[a] = true
        for (const b of singles) {
          if (b === a) continue
          placed[b] = true
          if (fits(a) && fits(b)) found = [a, b]
          placed[b] = false
          if (found) break
        }
        placed[a] = false
        if (found) break
      }
      if (!found) {
        failed = true
        break
      }
      placed[found[0]] = placed[found[1]] = true
      faces[found[0]] = fa
      faces[found[1]] = fb
      order.unshift(found)
    }
    if (!failed) return { faces, solution: order }
  }
  return null
}

function randomArrangement(
  size: number,
  slots: readonly number[],
  faces: readonly Face[],
  rng: Rng,
): (Face | null)[] {
  const out = Array<Face | null>(size).fill(null)
  const mixed = shuffled(faces, rng)
  slots.forEach((slot, i) => (out[slot] = mixed[i]))
  return out
}

export interface Deal {
  readonly faces: (Face | null)[]
  /** The winning order a Winnable deal was built from; `null` if Random. */
  readonly solution: Step[] | null
  /** A Winnable deal the builder could not make, dealt at random instead. */
  readonly fellBack: boolean
}

/**
 * The layout's number of tiles, drawn as whole pairs from the full set's 72,
 * then arranged. Pagoda and Fortress take every pair; the smaller layouts a
 * random selection, so a kind may come up twice, four times or not at all.
 */
export function deal(layout: LayoutId, type: DealType, rng: Rng): Deal {
  const geometry = geometryOf(layout)
  const pairs = shuffled(fullSetPairs(), rng).slice(0, geometry.size / 2)
  const slots = geometry.positions.map((_, i) => i)
  if (type === 'winnable') {
    const built = buildWinnable(geometry, slots, pairs, rng)
    if (built) return { ...built, fellBack: false }
  }
  return {
    faces: randomArrangement(geometry.size, slots, pairs.flat(), rng),
    solution: null,
    fellBack: type === 'winnable',
  }
}

export interface Reshuffle {
  readonly faces: (Face | null)[]
  readonly solution: Step[] | null
  /**
   * False when a Winnable reshuffle found no clearable arrangement of what is
   * left -- the shape itself forbids one, e.g. the last two tiles stacked.
   * Always true for Random, which promises nothing.
   */
  readonly guaranteed: boolean
}

/** Rearranges the faces still on the table among the same places. */
export function reshuffle(
  geometry: Geometry,
  faces: readonly (Face | null)[],
  type: DealType,
  rng: Rng,
): Reshuffle {
  const slots: number[] = []
  const left: Face[] = []
  faces.forEach((face, i) => {
    if (face === null) return
    slots.push(i)
    left.push(face)
  })
  if (type === 'winnable') {
    const built = buildWinnable(geometry, slots, pairUp(left), rng)
    if (built) return { ...built, guaranteed: true }
  }
  return {
    faces: randomArrangement(geometry.size, slots, left, rng),
    solution: null,
    guaranteed: type === 'random',
  }
}
