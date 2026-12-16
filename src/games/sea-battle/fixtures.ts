import { FLEET, parseCell, SIZE, type Fleet } from './fleet'

/**
 * Fixed fleets for the tests, the same two the design doc's test cases use.
 * Listed in fleet order (Galleon, Frigates, Brigs, Sloops); each entry is a
 * ship's bow and stern, or a single cell for a Sloop.
 */
export const FLEET_A_SPECS = [
  'A1-A4',
  'C1-E1',
  'A6-A8',
  'C3-C4',
  'C10-D10',
  'G1-G2',
  'E6',
  'G8',
  'I3',
  'J10',
]

export const FLEET_B_SPECS = [
  'J3-J6',
  'B2-D2',
  'F10-H10',
  'A5-A6',
  'E5-F5',
  'H2-H3',
  'A9',
  'D8',
  'G7',
  'C6',
]

/** The cells from bow to stern of a spec such as "C1-E1". */
export function specCells(spec: string): number[] {
  const [from, to = from] = spec.split('-').map(parseCell)
  const step = Math.floor(from / SIZE) === Math.floor(to / SIZE) ? 1 : SIZE
  const cells: number[] = []
  for (let cell = from; cell <= to; cell += step) cells.push(cell)
  return cells
}

export function fleetFrom(specs: readonly string[]): Fleet {
  return specs.map((spec, slot) => ({
    kind: FLEET[slot],
    cells: specCells(spec),
  }))
}

export const FLEET_A = fleetFrom(FLEET_A_SPECS)
export const FLEET_B = fleetFrom(FLEET_B_SPECS)

/**
 * A seeded generator (mulberry32), so random fleets and computer shots are
 * repeatable. Nearby seeds give unrelated sequences, which a plain LCG's first
 * outputs don't -- and the tests lean on seeds 1, 2, 3...
 */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
