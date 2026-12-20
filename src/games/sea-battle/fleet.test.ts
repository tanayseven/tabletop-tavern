import { describe, expect, it } from 'vitest'
import { FLEET_A, specCells } from './fixtures'
import {
  around,
  beside,
  cellName,
  draftOf,
  emptyDraft,
  FLEET,
  fleetOf,
  isLegalFleet,
  nextUnplaced,
  parseCell,
  pickUp,
  placementProblem,
  placeShip,
  randomFleet,
  SHIP_TYPES,
  shipCells,
  slotAt,
  unplacedCount,
  type Fleet,
} from './fleet'
import { seededRng } from '../shared/random'

const cell = parseCell

describe('the sea', () => {
  it('names cells with a row letter and a column number', () => {
    expect(cellName(0)).toBe('A1')
    expect(cellName(9)).toBe('A10')
    expect(cellName(16)).toBe('B7')
    expect(cellName(99)).toBe('J10')
    expect(parseCell('B7')).toBe(16)
    expect(parseCell('J10')).toBe(99)
  })

  it('counts diagonals as around, but not as beside', () => {
    expect(around(cell('A1')).map(cellName).sort()).toEqual(['A2', 'B1', 'B2'])
    expect(beside(cell('B2')).map(cellName).sort()).toEqual([
      'A2',
      'B1',
      'B3',
      'C2',
    ])
  })
})

describe('the fleet', () => {
  it('is ten ships and twenty cells', () => {
    expect(FLEET).toHaveLength(10)
    const cells = FLEET.reduce((sum, kind) => sum + SHIP_TYPES[kind].size, 0)
    expect(cells).toBe(20)
    expect(FLEET.filter((k) => k === 'galleon')).toHaveLength(1)
    expect(FLEET.filter((k) => k === 'frigate')).toHaveLength(2)
    expect(FLEET.filter((k) => k === 'brig')).toHaveLength(3)
    expect(FLEET.filter((k) => k === 'sloop')).toHaveLength(4)
  })
})

describe('shipCells', () => {
  it('runs across from the left cell and down from the top cell', () => {
    expect(shipCells(cell('B2'), 3, 'across')!.map(cellName)).toEqual([
      'B2',
      'B3',
      'B4',
    ])
    expect(shipCells(cell('B2'), 3, 'down')!.map(cellName)).toEqual([
      'B2',
      'C2',
      'D2',
    ])
  })

  it('refuses a ship that would run off the edge', () => {
    expect(shipCells(cell('E10'), 2, 'across')).toBeNull()
    expect(shipCells(cell('H1'), 4, 'down')).toBeNull()
    expect(shipCells(cell('G1'), 4, 'down')).not.toBeNull()
  })
})

describe('placementProblem', () => {
  const placed = [specCells('C3-C4')]

  it('allows a ship clear of the others', () => {
    expect(placementProblem(placed, specCells('E3-E4'))).toBeNull()
  })

  it('refuses a ship off the edge', () => {
    expect(placementProblem(placed, null)).toBe('off-edge')
  })

  it('refuses a ship that overlaps another', () => {
    expect(placementProblem(placed, specCells('C2-C3'))).toBe('overlap')
  })

  it('refuses a ship that touches another side by side or end to end', () => {
    expect(placementProblem(placed, specCells('D3-D4'))).toBe('touch')
    expect(placementProblem(placed, specCells('C5-C6'))).toBe('touch')
  })

  it('refuses a ship that touches another only at a corner', () => {
    expect(placementProblem(placed, [cell('B5')])).toBe('touch')
    expect(placementProblem(placed, [cell('D2')])).toBe('touch')
  })
})

describe('isLegalFleet', () => {
  it('accepts the fixture fleet', () => {
    expect(isLegalFleet(FLEET_A)).toBe(true)
  })

  it('rejects a fleet that is short a ship', () => {
    expect(isLegalFleet(FLEET_A.slice(0, 9))).toBe(false)
  })

  it('rejects touching ships', () => {
    const touching: Fleet = FLEET_A.map((ship, slot) =>
      slot === 9 ? { ...ship, cells: [cell('B5')] } : ship,
    )
    expect(isLegalFleet(touching)).toBe(false)
  })

  it('rejects a bent ship', () => {
    const bent: Fleet = FLEET_A.map((ship, slot) =>
      slot === 1
        ? { ...ship, cells: [cell('C1'), cell('D1'), cell('D2')] }
        : ship,
    )
    expect(isLegalFleet(bent)).toBe(false)
  })
})

describe('randomFleet', () => {
  it('is always complete and legal', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const fleet = randomFleet(seededRng(seed))
      expect(isLegalFleet(fleet)).toBe(true)
    }
  })

  it('is the same for the same random numbers', () => {
    expect(randomFleet(seededRng(7))).toEqual(randomFleet(seededRng(7)))
  })

  it('varies with the random numbers', () => {
    expect(randomFleet(seededRng(7))).not.toEqual(randomFleet(seededRng(8)))
  })

  it('still fits when every choice is the first', () => {
    expect(isLegalFleet(randomFleet(() => 0))).toBe(true)
  })
})

describe('placement drafts', () => {
  it('starts empty, with the Galleon first in line', () => {
    const draft = emptyDraft()
    expect(fleetOf(draft)).toBeNull()
    expect(nextUnplaced(draft)).toBe(0)
    expect(unplacedCount(draft, 'sloop')).toBe(4)
  })

  it('is not a fleet until all ten ships are placed', () => {
    const nine = pickUp(draftOf(FLEET_A), 9)
    expect(fleetOf(nine)).toBeNull()
    expect(nextUnplaced(nine)).toBe(9)

    const result = placeShip(nine, 9, cell('J10'), 'across')
    expect(result.ok).toBe(true)
    if (result.ok) expect(fleetOf(result.draft)).toEqual(FLEET_A)
  })

  it('refuses a ship that would run off the edge', () => {
    const draft = pickUp(draftOf(FLEET_A), 5)
    expect(placeShip(draft, 5, cell('E10'), 'across')).toEqual({
      ok: false,
      problem: 'off-edge',
    })
  })

  it('refuses a ship that would overlap another', () => {
    const draft = pickUp(draftOf(FLEET_A), 5)
    expect(placeShip(draft, 5, cell('C2'), 'across')).toEqual({
      ok: false,
      problem: 'overlap',
    })
  })

  it('refuses a ship that would touch another, even at a corner', () => {
    const draft = pickUp(draftOf(FLEET_A), 9)
    expect(placeShip(draft, 9, cell('B5'), 'across')).toEqual({
      ok: false,
      problem: 'touch',
    })
  })

  it('ignores the ship being placed when checking for collisions', () => {
    // Re-placing the Galleon over its own A1-A4 overlaps only itself.
    expect(placeShip(draftOf(FLEET_A), 0, cell('A1'), 'across').ok).toBe(true)
  })

  it('finds the ship under a cell, to pick it back up', () => {
    const draft = draftOf(FLEET_A)
    expect(slotAt(draft, cell('A3'))).toBe(0)
    expect(slotAt(draft, cell('J10'))).toBe(9)
    expect(slotAt(draft, cell('J1'))).toBeNull()
    expect(slotAt(pickUp(draft, 0), cell('A3'))).toBeNull()
  })

  it('places the same ship down or across by orientation', () => {
    const across = placeShip(emptyDraft(), 0, cell('A1'), 'across')
    const down = placeShip(emptyDraft(), 0, cell('A1'), 'down')
    expect(across.ok && across.draft[0]!.map(cellName)).toEqual([
      'A1',
      'A2',
      'A3',
      'A4',
    ])
    expect(down.ok && down.draft[0]!.map(cellName)).toEqual([
      'A1',
      'B1',
      'C1',
      'D1',
    ])
  })

  it('picks the next ship of a kind', () => {
    const draft = draftOf(FLEET_A)
    const noBrigs = pickUp(pickUp(draft, 3), 5)
    expect(nextUnplaced(noBrigs, 'brig')).toBe(3)
    expect(nextUnplaced(noBrigs, 'sloop')).toBeNull()
    expect(unplacedCount(noBrigs, 'brig')).toBe(2)
  })
})
