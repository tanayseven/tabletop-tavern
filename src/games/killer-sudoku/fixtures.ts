import type { Rng } from '../shared/difficulty'
import { parseCages, parseGrid, type Cage, type Grid } from './grid'

/**
 * Test fixtures shared by the rules, generator and component tests. Not
 * imported by the game itself.
 */

/**
 * The design doc's reference puzzle: a fixed Medium puzzle known to have
 * exactly one solution, which the doc's test cases are built on. Letters give
 * the cages, one per cell, numbered across each row from the top left; the
 * totals are worked out from the solution.
 */
export const REFERENCE_SOLUTION =
  '876951324325684791491237586534712869217869453689345172953428617142576938768193245'
export const REFERENCE_LAYOUT =
  'oxhhssncloxhwmmnclrrrwuunngqrpbbuttgqfpyvvtggAfpyyvvjjAApzyekjiBBdzaekkidddaaakii'

export function referenceSolution(): Grid {
  return parseGrid(REFERENCE_SOLUTION)
}

export function referenceCages(): Cage[] {
  return parseCages(REFERENCE_LAYOUT, referenceSolution())
}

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
