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
