import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { BOX_IDS, isOver, type Sheet } from './game'
import { yacht, type OnlineState } from './net'

const rng0: Rng = () => 0

/** Dice that land on these faces in order, five to a roll. */
function dice(...rolls: string[]): Rng {
  const faces = rolls.flatMap((r) => Array.from(r, Number))
  let i = 0
  return () => (faces[Math.min(i++, faces.length - 1)] - 1) / 6 + 0.01
}

function act(state: OnlineState, player: number, action: unknown, rng = rng0) {
  const next = yacht.apply(state, player, action, rng)
  if (!next) throw new Error(`player ${player} can't ${JSON.stringify(action)}`)
  return next
}

/** A sheet with every box filled but `open`. */
function nearlyFull(open: string): Sheet {
  return Object.fromEntries(
    BOX_IDS.map((box) => [box, box === open ? null : 0]),
  ) as unknown as Sheet
}

describe('online Yacht', () => {
  it('seats one to four players, the first seat starting', () => {
    expect(yacht.seats).toEqual({ min: 1, max: 4 })
    const state = yacht.init(3, rng0, {})
    expect(state.game.sheets).toHaveLength(3)
    expect(yacht.toAct(state)).toEqual([0])
  })

  it('rolls on the host, holds, rerolls the rest and scores', () => {
    let state = yacht.init(2, rng0, {})
    expect(yacht.apply(state, 0, { type: 'score', box: 'ones' }, rng0)).toBe(
      null,
    )
    state = act(state, 0, { type: 'roll' }, dice('11236'))
    expect(state.game.dice).toEqual([1, 1, 2, 3, 6])

    state = act(state, 0, { type: 'toggle', die: 0 })
    state = act(state, 0, { type: 'toggle', die: 1 })
    state = act(state, 0, { type: 'roll' }, dice('41111'))
    expect(state.game.dice).toEqual([1, 1, 1, 1, 1])

    state = act(state, 0, { type: 'score', box: 'yacht' })
    expect(state.game.sheets[0].yacht).toBe(50)
    expect(yacht.toAct(state)).toEqual([1])
  })

  it('refuses moves out of turn, a fourth roll and a filled box', () => {
    let state = yacht.init(2, rng0, {})
    expect(yacht.apply(state, 1, { type: 'roll' }, rng0)).toBeNull()
    state = act(state, 0, { type: 'roll' }, dice('12345'))
    state = act(state, 0, { type: 'roll' }, dice('12345'))
    state = act(state, 0, { type: 'roll' }, dice('12345'))
    expect(yacht.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()
    expect(yacht.apply(state, 0, { type: 'toggle', die: 0 }, rng0)).toBeNull()
    state = act(state, 0, { type: 'score', box: 'little-straight' })

    state = act(state, 1, { type: 'roll' }, dice('12345'))
    state = act(state, 1, { type: 'score', box: 'ones' })
    state = act(state, 0, { type: 'roll' }, dice('12345'))
    expect(
      yacht.apply(state, 0, { type: 'score', box: 'little-straight' }, rng0),
    ).toBeNull()
  })

  it('rejects malformed actions', () => {
    const state = act(yacht.init(2, rng0, {}), 0, { type: 'roll' })
    for (const action of [
      null,
      'roll',
      { type: 'nope' },
      { type: 'toggle' },
      { type: 'toggle', die: 5 },
      { type: 'toggle', die: 1.5 },
      { type: 'hold', held: [true] },
      { type: 'hold', held: [1, 0, 0, 0, 0] },
      { type: 'score', box: 'bonus' },
      { type: 'score' },
      { type: 'again' },
    ]) {
      expect(
        yacht.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('ends when every box is filled, and anyone starts the next game', () => {
    let state: OnlineState = {
      game: {
        ...yacht.init(2, rng0, {}).game,
        sheets: [nearlyFull(''), nearlyFull('choice')],
        turn: 1,
      },
    }
    state = act(state, 1, { type: 'roll' }, dice('66666'))
    state = act(state, 1, { type: 'score', box: 'choice' })
    expect(isOver(state.game)).toBe(true)
    expect(yacht.toAct(state)).toEqual([0, 1])
    expect(yacht.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()

    state = act(state, 0, { type: 'again' })
    expect(isOver(state.game)).toBe(false)
    expect(state.game.turn).toBe(1) // the first turn moves on a seat
  })

  it('has a computer that plays whole turns and leaves rematches to people', () => {
    const brain = yacht.computer!
    for (const difficulty of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      let state = yacht.init(2, rng0, {})
      state = { game: { ...state.game, turn: 1 } }
      expect(brain.choose(state, 1, difficulty, rng0)).toEqual({ type: 'roll' })
      for (let step = 0; step < 10 && yacht.toAct(state)[0] === 1; step++) {
        const move = brain.choose(state, 1, difficulty, Math.random)
        const next = yacht.apply(state, 1, move, Math.random)
        expect(next, JSON.stringify(move)).not.toBeNull()
        state = next!
      }
      expect(yacht.toAct(state)).toEqual([0])
      expect(BOX_IDS.some((box) => state.game.sheets[1][box] !== null)).toBe(
        true,
      )
    }
    const over: OnlineState = {
      game: { ...yacht.init(1, rng0, {}).game, sheets: [nearlyFull('')] },
    }
    expect(brain.choose(over, 0, 'hard', rng0)).toBeNull()
  })

  it('shows players and watchers the same table, as plain data', () => {
    const state = act(yacht.init(2, rng0, {}), 0, { type: 'roll' })
    expect(yacht.view(state, null)).toEqual(yacht.view(state, 1))
    expect(JSON.parse(JSON.stringify(yacht.view(state, null)))).toEqual(
      yacht.view(state, null),
    )
  })
})
