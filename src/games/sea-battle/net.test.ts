import { describe, expect, it } from 'vitest'
import { FLEET_A, FLEET_B, specCells } from './fixtures'
import { parseCell, type Fleet } from './fleet'
import { seaBattle, type OnlineState } from './net'
import { seededRng } from '../shared/random'

const rng0 = () => 0
const rng1 = () => 0.99

function must(state: OnlineState, player: number, action: unknown) {
  const next = seaBattle.apply(state, player, action, rng0)
  if (!next) throw new Error(`${JSON.stringify(action)} refused`)
  return next
}

/** Both fleets in; player 0 (FLEET_A) fires first. */
function battle(): OnlineState {
  let state = seaBattle.init(2, rng0, {})
  state = must(state, 0, { type: 'fleet', ships: FLEET_A })
  return must(state, 1, { type: 'fleet', ships: FLEET_B })
}

function fireAll(state: OnlineState, player: number, cells: string[]) {
  for (const cell of cells) {
    state = must(state, player, { type: 'fire', cell: parseCell(cell) })
  }
  return state
}

/** Every cell of a fleet, as JSON numbers, for leak checks. */
function cellsOf(fleet: Fleet): number[] {
  return fleet.flatMap((ship) => ship.cells)
}

describe('online Sea Battle', () => {
  it('has both players place their fleets at once', () => {
    let state = seaBattle.init(2, rng1, {})
    expect(state.first).toBe(1)
    expect(seaBattle.toAct(state)).toEqual([0, 1])

    state = must(state, 1, { type: 'fleet', ships: FLEET_B })
    expect(seaBattle.toAct(state)).toEqual([0])
    expect(state.game).toBeNull()
    // A second fleet from the same player is refused.
    expect(
      seaBattle.apply(state, 1, { type: 'fleet', ships: FLEET_A }, rng0),
    ).toBeNull()

    state = must(state, 0, { type: 'fleet', ships: FLEET_A })
    expect(state.game).not.toBeNull()
    expect(seaBattle.toAct(state)).toEqual([1])
  })

  it('refuses illegal fleets and malformed actions', () => {
    const state = seaBattle.init(2, rng0, {})
    const touching = FLEET_A.map((ship, i) =>
      i === 6 ? { ...ship, cells: [parseCell('B1')] } : ship,
    )
    for (const action of [
      null,
      'fleet',
      { type: 'fleet' },
      { type: 'fleet', ships: FLEET_A.slice(1) },
      { type: 'fleet', ships: touching },
      { type: 'fleet', ships: [...FLEET_A.slice(0, 9), { kind: 'raft' }] },
      {
        type: 'fleet',
        ships: [...FLEET_A.slice(0, 9), { kind: 'sloop', cells: [100] }],
      },
      { type: 'fire', cell: 0 }, // placement isn't over
      { type: 'again' },
    ]) {
      expect(
        seaBattle.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }

    const fighting = battle()
    for (const action of [
      { type: 'fire', cell: -1 },
      { type: 'fire', cell: 100 },
      { type: 'fire', cell: 2.5 },
      { type: 'fire' },
      { type: 'fleet', ships: FLEET_A },
      { type: 'again' },
    ]) {
      expect(
        seaBattle.apply(fighting, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('keeps the turn on a hit, passes it on a miss, and refuses out-of-turn or repeat shots', () => {
    let state = battle()
    expect(
      seaBattle.apply(state, 1, { type: 'fire', cell: 0 }, rng0),
    ).toBeNull()
    // J3 is part of player 1's Galleon.
    state = fireAll(state, 0, ['J3'])
    expect(seaBattle.toAct(state)).toEqual([0])
    expect(
      seaBattle.apply(state, 0, { type: 'fire', cell: parseCell('J3') }, rng0),
    ).toBeNull()
    state = fireAll(state, 0, ['A1'])
    expect(state.game!.lastShot?.kind).toBe('miss')
    expect(seaBattle.toAct(state)).toEqual([1])
  })

  it('ends when a fleet is gone, counts the win, and starts again on request', () => {
    let state = battle()
    const all = FLEET_B.flatMap((ship) => ship.cells)
    for (const cell of all) {
      state = must(state, 0, { type: 'fire', cell })
    }
    expect(state.game!.winner).toBe(0)
    expect(state.wins).toEqual([1, 0])
    expect(seaBattle.toAct(state)).toEqual([0, 1])
    expect(seaBattle.computer!.choose(state, 1, 'hard', rng0)).toBeNull()
    expect(
      seaBattle.apply(state, 0, { type: 'fire', cell: 99 }, rng0),
    ).toBeNull()
    // Both fleets are shown once it's over.
    expect(seaBattle.view(state, null).revealed).toEqual([FLEET_A, FLEET_B])

    state = must(state, 1, { type: 'again' })
    expect(state.game).toBeNull()
    expect(state.fleets).toEqual([null, null])
    expect(state.wins).toEqual([1, 0])
    expect(seaBattle.toAct(state)).toEqual([0, 1])
  })

  it('never shows a player the other fleet, or a watcher either', () => {
    let state = seaBattle.init(2, rng0, {})
    state = must(state, 0, { type: 'fleet', ships: FLEET_A })
    // Placement: player 1 and the watcher learn only that player 0 is ready.
    expect(seaBattle.view(state, 1).fleet).toBeNull()
    expect(seaBattle.view(state, 1).ready).toEqual([true, false])
    expect(JSON.stringify(seaBattle.view(state, null))).not.toContain('galleon')

    state = must(state, 1, { type: 'fleet', ships: FLEET_B })
    state = fireAll(state, 0, ['J3', 'A1'])
    const mine = seaBattle.view(state, 0)
    expect(mine.fleet).toEqual(FLEET_A)
    expect(mine.revealed).toBeNull()
    expect(seaBattle.view(state, 1).fleet).toEqual(FLEET_B)

    for (const viewer of [0, 1, null] as const) {
      const text = JSON.stringify(seaBattle.view(state, viewer))
      const hidden =
        viewer === 0 ? [FLEET_B] : viewer === 1 ? [FLEET_A] : [FLEET_A, FLEET_B]
      for (const fleet of hidden) {
        expect(text).not.toContain(JSON.stringify(fleet[0].cells))
        expect(text).not.toContain(JSON.stringify(fleet))
      }
      // Ship kinds appear only in your own fleet.
      expect(text.includes('"kind":"galleon"')).toBe(viewer !== null)
    }
    // The public record shows the hit, but not the rest of the ship.
    const marks = seaBattle.view(state, null).marks[1]
    expect(marks[parseCell('J3')]).toBe('hit')
    for (const cell of specCells('J4-J6')) expect(marks[cell]).toBe('untried')
    expect(cellsOf(FLEET_B)).toContain(parseCell('J4'))
  })

  it('has a computer that places a fleet and fires legally at every level', () => {
    const brain = seaBattle.computer!
    for (const level of brain.difficulties) {
      const rng = seededRng(3)
      let state = seaBattle.init(2, rng, {})
      for (const seat of [0, 1]) {
        const placed = seaBattle.apply(
          state,
          seat,
          brain.choose(state, seat, level.id, rng),
          rng,
        )
        expect(placed).not.toBeNull()
        state = placed!
      }
      let shots = 0
      while (state.game!.winner === null && shots < 300) {
        const seat = seaBattle.toAct(state)[0]
        const next = seaBattle.apply(
          state,
          seat,
          brain.choose(state, seat, level.id, rng),
          rng,
        )
        expect(next, level.id).not.toBeNull()
        state = next!
        shots++
      }
      expect(state.game!.winner).not.toBeNull()
    }
  })

  it('has JSON-safe views', () => {
    const view = seaBattle.view(battle(), 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
