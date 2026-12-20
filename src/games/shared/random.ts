import type { Rng } from './difficulty'

/**
 * Randomness that knows nothing about any one game: a shuffle, and a seeded
 * generator for anything that must come out the same from the same number.
 */

/** A Fisher-Yates shuffle into a new array; `items` is left untouched. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/**
 * A small, fast seeded generator (mulberry32): the same seed gives the same
 * sequence on every device. Deal numbers, puzzle numbers, board seeds and
 * online races all depend on it bit-for-bit -- several docs promise that a
 * number gives the same layout in every later version -- so it must never
 * change.
 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
