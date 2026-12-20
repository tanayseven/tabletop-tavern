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
