import type { Rng } from '../shared/difficulty'

/**
 * Test fixtures shared by the rules, generator and component tests. Not
 * imported by the game itself.
 */

/**
 * The design doc's reference puzzle: a fixed puzzle known to have exactly one
 * solution, which every test case on that page is built on. `.` is an empty
 * cell, numbered across each row from the top left.
 */
export const REFERENCE = '62.....1.26.264.3...1..2.4.....5.423'

/** Its one solution, as the doc's "one cell left" case completes it. */
export const REFERENCE_SOLUTION = '625314413265264531531642342156156423'

/**
 * A small seeded generator (mulberry32), so a test can ask for "a random
 * puzzle" and get the same one every run.
 */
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
