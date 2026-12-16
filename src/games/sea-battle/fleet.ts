import { pick, type Rng } from '../shared/difficulty'

/**
 * The sea and the fleet: grid geometry, the ten ships, and the placement rules
 * — straight, inside the grid, never overlapping and never touching, not even
 * at a corner. Shooting lives in `game.ts`; nothing here knows about turns.
 *
 * A cell is an index `row * SIZE + column`, rows A–J top to bottom and columns
 * 1–10 left to right, so index 0 is A1 and 99 is J10.
 */

export const SIZE = 10
export const CELL_COUNT = SIZE * SIZE
const ROW_LETTERS = 'ABCDEFGHIJ'

export type ShipKind = 'galleon' | 'frigate' | 'brig' | 'sloop'

export interface ShipType {
  readonly kind: ShipKind
  readonly name: string
  readonly size: number
}

export const SHIP_TYPES: Record<ShipKind, ShipType> = {
  galleon: { kind: 'galleon', name: 'Galleon', size: 4 },
  frigate: { kind: 'frigate', name: 'Frigate', size: 3 },
  brig: { kind: 'brig', name: 'Brig', size: 2 },
  sloop: { kind: 'sloop', name: 'Sloop', size: 1 },
}

/** The kinds in the order the placement screen offers them: largest first. */
export const KINDS: readonly ShipKind[] = [
  'galleon',
  'frigate',
  'brig',
  'sloop',
]

/**
 * The traditional fleet, one entry per ship, largest first. A fleet and a
 * placement draft are both indexed by this list, so slot 0 is always the
 * Galleon and slots 6–9 the Sloops.
 */
export const FLEET: readonly ShipKind[] = [
  'galleon',
  'frigate',
  'frigate',
  'brig',
  'brig',
  'brig',
  'sloop',
  'sloop',
  'sloop',
  'sloop',
]

export interface Ship {
  readonly kind: ShipKind
  /** Bow first: the left cell of a ship running across, the top of one down. */
  readonly cells: readonly number[]
}

export type Fleet = readonly Ship[]

export type Orientation = 'across' | 'down'

export function rowOf(cell: number): number {
  return Math.floor(cell / SIZE)
}

export function columnOf(cell: number): number {
  return cell % SIZE
}

/** "A1" … "J10". */
export function cellName(cell: number): string {
  return `${ROW_LETTERS[rowOf(cell)]}${columnOf(cell) + 1}`
}

/** The inverse of `cellName`, for tests and fixtures. */
export function parseCell(name: string): number {
  const row = ROW_LETTERS.indexOf(name[0].toUpperCase())
  const column = Number(name.slice(1)) - 1
  if (row < 0 || !(column >= 0 && column < SIZE)) {
    throw new Error(`not a cell: ${name}`)
  }
  return row * SIZE + column
}

/** The up-to-eight cells around `cell`, diagonals included. */
export function around(cell: number): number[] {
  const row = rowOf(cell)
  const column = columnOf(cell)
  const out: number[] = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr
      const c = column + dc
      if ((dr || dc) && r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
        out.push(r * SIZE + c)
      }
    }
  }
  return out
}

/** The up-to-four cells directly above, below, left and right of `cell`. */
export function beside(cell: number): number[] {
  return around(cell).filter(
    (other) =>
      rowOf(other) === rowOf(cell) || columnOf(other) === columnOf(cell),
  )
}

/**
 * The cells a ship of `size` would cover from `bow`, or `null` if it would
 * run off the edge of the grid.
 */
export function shipCells(
  bow: number,
  size: number,
  orientation: Orientation,
): number[] | null {
  if (bow < 0 || bow >= CELL_COUNT) return null
  const across = orientation === 'across'
  const end = (across ? columnOf(bow) : rowOf(bow)) + size
  if (end > SIZE) return null
  return Array.from({ length: size }, (_, k) =>
    across ? bow + k : bow + k * SIZE,
  )
}

/** Why a ship can't go somewhere, in the order the rules are checked. */
export type PlacementProblem = 'off-edge' | 'overlap' | 'touch'

export const PROBLEM_TEXT: Record<PlacementProblem, string> = {
  'off-edge': 'it would run off the edge of the grid',
  overlap: 'it would overlap another ship',
  touch: 'it would touch another ship, even at a corner',
}

/**
 * Whether `cells` (from `shipCells`, so `null` means off the edge) may join
 * the ships already at `placed`. `null` means it may.
 */
export function placementProblem(
  placed: readonly (readonly number[])[],
  cells: readonly number[] | null,
): PlacementProblem | null {
  if (cells === null) return 'off-edge'
  const taken = new Set(placed.flat())
  if (cells.some((cell) => taken.has(cell))) return 'overlap'
  if (cells.some((cell) => around(cell).some((other) => taken.has(other)))) {
    return 'touch'
  }
  return null
}

/** True when `fleet` is exactly the traditional ten, all placed legally. */
export function isLegalFleet(fleet: Fleet): boolean {
  if (fleet.length !== FLEET.length) return false
  const kinds = fleet.map((ship) => ship.kind).sort()
  if (kinds.join() !== [...FLEET].sort().join()) return false
  return fleet.every((ship, index) => {
    const { size } = SHIP_TYPES[ship.kind]
    if (ship.cells.length !== size) return false
    const straight = (['across', 'down'] as const).some(
      (o) => shipCells(ship.cells[0], size, o)?.join() === ship.cells.join(),
    )
    const before = fleet.slice(0, index).map((s) => s.cells)
    return straight && placementProblem(before, ship.cells) === null
  })
}

/** Every legal spot for a ship of `size` among the ships at `placed`. */
function legalSpots(
  placed: readonly (readonly number[])[],
  size: number,
): number[][] {
  const spots: number[][] = []
  // A Sloop is the same ship either way round; counting it twice would only
  // double every spot's chance equally.
  const orientations: Orientation[] =
    size === 1 ? ['across'] : ['across', 'down']
  for (const orientation of orientations) {
    for (let bow = 0; bow < CELL_COUNT; bow++) {
      const cells = shipCells(bow, size, orientation)
      if (cells && placementProblem(placed, cells) === null) spots.push(cells)
    }
  }
  return spots
}

/** How many times a random fleet may start over before giving up. */
const FLEET_ATTEMPTS = 100

/**
 * A complete, legal fleet placed at random, largest ship first, each ship
 * chosen uniformly among the spots still open to it.
 *
 * Placing largest first means a dead end is rare — the traditional fleet
 * fills only a fifth of the sea — but it can happen, so it starts over a
 * bounded number of times rather than looping. `() => 0` packs the fleet into
 * the top-left corner, which always fits, so tests can rely on it.
 */
export function randomFleet(rng: Rng = Math.random): Fleet {
  for (let attempt = 0; attempt < FLEET_ATTEMPTS; attempt++) {
    const ships: Ship[] = []
    for (const kind of FLEET) {
      const spots = legalSpots(
        ships.map((s) => s.cells),
        SHIP_TYPES[kind].size,
      )
      if (spots.length === 0) break
      ships.push({ kind, cells: pick(spots, rng) })
    }
    if (ships.length === FLEET.length) return ships
  }
  throw new Error('could not place a fleet')
}

// --- Placement drafts -------------------------------------------------------

/**
 * A fleet being placed by hand: one entry per `FLEET` slot, `null` until that
 * ship is on the grid.
 */
export type Draft = readonly (readonly number[] | null)[]

export function emptyDraft(): Draft {
  return FLEET.map(() => null)
}

export function draftOf(fleet: Fleet): Draft {
  return fleet.map((ship) => ship.cells)
}

/** The fleet a finished draft describes, or `null` while ships are missing. */
export function fleetOf(draft: Draft): Fleet | null {
  if (draft.some((cells) => cells === null)) return null
  return draft.map((cells, slot) => ({ kind: FLEET[slot], cells: cells! }))
}

/** The first unplaced slot, or `null` when every ship is on the grid. */
export function nextUnplaced(draft: Draft, kind?: ShipKind): number | null {
  const slot = draft.findIndex(
    (cells, index) =>
      cells === null && (kind === undefined || FLEET[index] === kind),
  )
  return slot < 0 ? null : slot
}

/** How many ships of `kind` are still waiting to be placed. */
export function unplacedCount(draft: Draft, kind: ShipKind): number {
  return draft.filter((cells, slot) => cells === null && FLEET[slot] === kind)
    .length
}

/** The slot of the ship covering `cell`, if any. */
export function slotAt(draft: Draft, cell: number): number | null {
  const slot = draft.findIndex((cells) => cells?.includes(cell))
  return slot < 0 ? null : slot
}

export type PlaceResult =
  | { readonly ok: true; readonly draft: Draft }
  | { readonly ok: false; readonly problem: PlacementProblem }

/** Puts the ship in `slot` down with its bow at `bow`, if the rules allow. */
export function placeShip(
  draft: Draft,
  slot: number,
  bow: number,
  orientation: Orientation,
): PlaceResult {
  const cells = shipCells(bow, SHIP_TYPES[FLEET[slot]].size, orientation)
  const others = draft.filter(
    (c, index): c is readonly number[] => c !== null && index !== slot,
  )
  const problem = placementProblem(others, cells)
  if (problem) return { ok: false, problem }
  const next = [...draft]
  next[slot] = cells
  return { ok: true, draft: next }
}

/** Lifts the ship in `slot` back off the grid. */
export function pickUp(draft: Draft, slot: number): Draft {
  const next = [...draft]
  next[slot] = null
  return next
}
