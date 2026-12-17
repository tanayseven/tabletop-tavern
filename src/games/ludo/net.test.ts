import { describe, expect, it } from 'vitest'
import { gameOf, HOME, YARD } from './game'
import { ludo, playerAt, seatOf, type OnlineState } from './net'

/** An rng that yields the die faces given, in order, then repeats the last. */
function dice(...faces: number[]) {
  let k = 0
  return () => {
    const face = faces[Math.min(k++, faces.length - 1)]
    return (face - 1) / 6 + 0.01
  }
}

const rng0 = () => 0

/** A two-player game with Ruby (player 0) to roll. */
function fresh(): OnlineState {
  // Opening: Ruby 6, Amber 1.
  return ludo.init(2, dice(6, 1), {})
}

describe('online Ludo', () => {
  it('seats two to four players in the local game’s corners', () => {
    expect(ludo.seats).toEqual({ min: 2, max: 4 })
    expect(ludo.init(2, rng0, {}).game.active).toEqual([0, 2])
    expect(ludo.init(3, rng0, {}).game.active).toEqual([0, 1, 2])
    expect(ludo.init(4, rng0, {}).game.active).toEqual([0, 1, 2, 3])
    const state = ludo.init(2, rng0, {})
    expect(seatOf(state, 1)).toBe(2)
    expect(playerAt(state, 2)).toBe(1)
  })

  it('rolls the opening on the host, and the winner goes first', () => {
    const state = ludo.init(2, dice(2, 5), {})
    expect(state.opening.rounds[0]).toEqual([
      { seat: 0, roll: 2 },
      { seat: 2, roll: 5 },
    ])
    expect(state.game.turn).toBe(2)
    expect(ludo.toAct(state)).toEqual([1])
  })

  it('rolls with the host’s rng and lets only the player to move act', () => {
    const state = fresh()
    expect(ludo.toAct(state)).toEqual([0])
    expect(ludo.apply(state, 1, { type: 'roll' }, dice(6))).toBeNull()

    const rolled = ludo.apply(state, 0, { type: 'roll' }, dice(6))!
    expect(rolled.game.roll).toBe(6)
    expect(rolled.game.last).toEqual({ kind: 'rolled', seat: 0, roll: 6 })
    // A roll is waiting: rolling again is refused, moving is not.
    expect(ludo.apply(rolled, 0, { type: 'roll' }, dice(6))).toBeNull()
    const moved = ludo.apply(rolled, 0, { type: 'move', token: 2 }, rng0)!
    expect(moved.game.tokens[0][2]).toBe(0)
    // A 6 earns another roll.
    expect(ludo.toAct(moved)).toEqual([0])
  })

  it('passes the turn when no token can use the roll', () => {
    const state = ludo.apply(fresh(), 0, { type: 'roll' }, dice(3))!
    expect(state.game.last).toEqual({ kind: 'stuck', seat: 0, roll: 3 })
    expect(ludo.toAct(state)).toEqual([1])
  })

  it('refuses illegal and malformed moves', () => {
    const rolled = ludo.apply(fresh(), 0, { type: 'roll' }, dice(6))!
    expect(ludo.apply(rolled, 1, { type: 'move', token: 0 }, rng0)).toBeNull()
    for (const action of [
      null,
      'roll',
      { type: 'move' },
      { type: 'move', token: -1 },
      { type: 'move', token: 4 },
      { type: 'move', token: 0.5 },
      { type: 'again' },
      { type: 'fly' },
    ]) {
      expect(ludo.apply(rolled, 0, action, rng0), JSON.stringify(action)).toBe(
        null,
      )
    }
    // Moving before rolling.
    expect(ludo.apply(fresh(), 0, { type: 'move', token: 0 }, rng0)).toBeNull()
  })

  it('ends with a win, counts it, and starts again on request', () => {
    const state: OnlineState = {
      ...fresh(),
      game: gameOf({
        active: [0, 2],
        tokens: { 0: [HOME, HOME, HOME, HOME - 2] },
        turn: 0,
      }),
    }
    const rolled = ludo.apply(state, 0, { type: 'roll' }, dice(2))!
    const won = ludo.apply(rolled, 0, { type: 'move', token: 3 }, rng0)!
    expect(won.game.winner).toBe(0)
    expect(won.wins).toEqual([1, 0])
    expect(ludo.toAct(won)).toEqual([0, 1])
    expect(ludo.apply(won, 1, { type: 'roll' }, rng0)).toBeNull()

    const again = ludo.apply(won, 1, { type: 'again' }, dice(1, 4))!
    expect(again.game.winner).toBeNull()
    expect(again.game.tokens[0]).toEqual([YARD, YARD, YARD, YARD])
    expect(again.game.turn).toBe(2)
    expect(again.wins).toEqual([1, 0])
  })

  it('has a computer that rolls, then moves a legal token', () => {
    const brain = ludo.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
    const state = fresh()
    expect(brain.choose(state, 0, 'hard', rng0)).toEqual({ type: 'roll' })
    const rolled = ludo.apply(state, 0, { type: 'roll' }, dice(6))!
    for (const level of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      const action = brain.choose(rolled, 0, level, rng0)
      expect(ludo.apply(rolled, 0, action, rng0), level).not.toBeNull()
    }
  })

  it('leaves the rematch to the people', () => {
    const won: OnlineState = {
      ...fresh(),
      game: gameOf({ active: [0, 2], tokens: { 2: [HOME, HOME, HOME, HOME] } }),
    }
    expect(ludo.computer!.choose(won, 1, 'hard', rng0)).toBeNull()
  })

  it('shows players and watchers the same board, as plain data', () => {
    const state = ludo.apply(fresh(), 0, { type: 'roll' }, dice(6))!
    expect(ludo.view(state, 0)).toEqual(ludo.view(state, null))
    expect(JSON.parse(JSON.stringify(ludo.view(state, null)))).toEqual(
      ludo.view(state, null),
    )
  })
})
