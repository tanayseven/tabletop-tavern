import { describe, expect, it } from 'vitest'
import { FLEET_A, FLEET_B } from './fixtures'
import { cellName, parseCell, SHIP_TYPES } from './fleet'
import {
  afloat,
  afloatKindsFromMarks,
  canFire,
  fire,
  isOver,
  newGame,
  type Game,
} from './game'

const cell = parseCell

/** Player 1 has fleet A, Player 2 fleet B, and Player 1 fires first. */
function start(first: 0 | 1 = 0): Game {
  return newGame([FLEET_A, FLEET_B], first)
}

/** Fires at each named cell in turn, whoever's shot it is. */
function shots(game: Game, ...names: string[]): Game {
  return names.reduce((g, name) => fire(g, cell(name)), game)
}

describe('turn order', () => {
  it('starts with whoever the toss winner chose', () => {
    expect(start(0).turn).toBe(0)
    expect(start(1).turn).toBe(1)
  })

  it('passes the turn on a miss', () => {
    const game = shots(start(), 'A1') // open sea in fleet B
    expect(game.lastShot).toMatchObject({ shooter: 0, kind: 'miss' })
    expect(game.turn).toBe(1)
  })

  it('keeps the turn on a hit', () => {
    const game = shots(start(), 'J3') // the Galleon's bow
    expect(game.lastShot).toMatchObject({ kind: 'hit', sunk: null })
    expect(game.turn).toBe(0)
  })

  it('keeps the turn on a sinking', () => {
    const game = shots(start(), 'A9')
    expect(game.lastShot).toMatchObject({ kind: 'sunk', sunk: 'sloop' })
    expect(game.turn).toBe(0)
  })

  it('ignores a shot at a cell already tried, without using the turn', () => {
    const missed = shots(start(), 'A1', 'J1') // Player 2 misses back
    expect(missed.turn).toBe(0)
    // Player 1 already tried A1; trying again is a no-op.
    expect(fire(missed, cell('A1'))).toBe(missed)
    expect(canFire(missed, cell('A1'))).toBe(false)
  })

  it("aims at the other side's sea, never the shooter's own", () => {
    // A1 is Player 1's own Galleon, but Player 1 fires at fleet B, where A1
    // is open sea.
    const game = shots(start(), 'A1')
    expect(game.marks[1][cell('A1')]).toBe('miss')
    expect(game.marks[0][cell('A1')]).toBe('untried')
  })
})

describe('sinking', () => {
  it('sinks a Sloop with a single hit', () => {
    const game = shots(start(), 'C6')
    expect(game.lastShot).toMatchObject({ kind: 'sunk', sunk: 'sloop' })
    expect(game.marks[1][cell('C6')]).toBe('sunk')
  })

  it('calls one hit on a Brig a hit, not a sinking', () => {
    const game = shots(start(), 'A5')
    expect(game.lastShot).toMatchObject({ kind: 'hit', sunk: null })
    expect(game.marks[1][cell('A5')]).toBe('hit')
  })

  it('sinks a ship when its last cell is hit, naming its kind', () => {
    const game = shots(start(), 'B2', 'C2', 'D2')
    expect(game.lastShot).toMatchObject({
      cell: cell('D2'),
      kind: 'sunk',
      sunk: 'frigate',
    })
    for (const name of ['B2', 'C2', 'D2']) {
      expect(game.marks[1][cell(name)]).toBe('sunk')
    }
  })

  it('marks every cell around a sunk ship as water, and refuses shots there', () => {
    const game = shots(start(), 'A5', 'A6') // the Brig along the top edge
    const water = ['A4', 'A7', 'B4', 'B5', 'B6', 'B7']
    for (const name of water) {
      expect(game.marks[1][cell(name)]).toBe('water')
      expect(fire(game, cell(name))).toBe(game)
    }
    expect(game.marks[1][cell('A3')]).toBe('untried')
  })

  it('keeps a miss beside a sunk ship as a miss', () => {
    const game = shots(start(), 'B9', 'J1', 'A9') // miss, P2 misses, sink
    expect(game.marks[1][cell('B9')]).toBe('miss')
    expect(game.marks[1][cell('A8')]).toBe('water')
  })

  it('counts the ships afloat', () => {
    expect(afloat(start(), 1)).toHaveLength(10)
    expect(afloat(shots(start(), 'C6', 'A9'), 1)).toHaveLength(8)
  })
})

/** Every cell of fleet B, so firing them in order sinks it without a miss. */
const ALL_B = FLEET_B.flatMap((ship) => ship.cells)

describe('winning', () => {
  it('wins the moment the last ship sinks, mid-run', () => {
    const game = ALL_B.reduce((g, c) => fire(g, c), start())
    expect(game.winner).toBe(0)
    expect(isOver(game)).toBe(true)
    expect(game.lastShot).toMatchObject({ kind: 'won', sunk: 'sloop' })
    expect(afloat(game, 1)).toHaveLength(0)
  })

  it('is not won while one ship is left', () => {
    const game = ALL_B.slice(0, -1).reduce((g, c) => fire(g, c), start())
    expect(game.winner).toBeNull()
    expect(game.turn).toBe(0)
  })

  it('ignores every shot after the game ends', () => {
    const game = ALL_B.reduce((g, c) => fire(g, c), start())
    for (let c = 0; c < 100; c++) expect(fire(game, c)).toBe(game)
  })
})

describe('afloatKindsFromMarks', () => {
  it('works out which kinds are left from the sunk cells alone', () => {
    const game = shots(start(), 'B2', 'C2', 'D2', 'C6', 'A5')
    const kinds = afloatKindsFromMarks(game.marks[1])
    expect(kinds).toHaveLength(8)
    expect(kinds.filter((k) => k === 'frigate')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'sloop')).toHaveLength(3)
    // The Brig at A5 is only hit, not sunk, so it still counts.
    expect(kinds.filter((k) => k === 'brig')).toHaveLength(3)
    expect(kinds.reduce((s, k) => s + SHIP_TYPES[k].size, 0)).toBe(16)
  })

  it('names the cells it fired at in the shot record', () => {
    const game = shots(start(), 'B7')
    expect(cellName(game.lastShot!.cell)).toBe('B7')
  })
})
