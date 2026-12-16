import type { Rng } from './game'

/**
 * The practice layout from the design doc's test cases, by row:
 *
 *   Star  Moon  Sun     Heart
 *   Spade Club  Diamond Anchor
 *   Moon  Star  Heart   Sun
 *   Club  Spade Anchor  Diamond
 */
export const PRACTICE = [0, 1, 2, 3, 4, 5, 6, 7, 1, 0, 3, 2, 5, 4, 7, 6]

/** A small seeded generator, so a "random" test is the same every run. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
