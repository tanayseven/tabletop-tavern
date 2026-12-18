import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { gameOf, TARGET, type Face } from './game'
import { farkle, playerAt, type OnlineState } from './net'

const rng0: Rng = () => 0
const rng1: Rng = () => 0.99

/** Dice that land on these faces in order, then on 1s. */
function dice(...faces: Face[]): Rng {
  let i = 0
  return () => {
    const face = faces[i++] ?? 1
    return (face - 1) / 6 + 0.01
  }
}

/** A started game where `first` rolls first (rules seat 0). */
function ordered(first = 0): OnlineState {
  const state = farkle.init(2, first === 0 ? rng0 : rng1, {})
  return farkle.apply(state, first, { type: 'order', first: true }, rng0)!
}

function act(state: OnlineState, player: number, action: unknown, rng = rng0) {
  const next = farkle.apply(state, player, action, rng)
  if (!next) throw new Error(`player ${player} can't ${JSON.stringify(action)}`)
  return next
}

describe('online Farkle', () => {
  it('lets only the toss winner choose the order', () => {
    const state = farkle.init(2, rng1, {})
    expect(state.tossWinner).toBe(1)
    expect(farkle.toAct(state)).toEqual([1])
    expect(
      farkle.apply(state, 0, { type: 'order', first: true }, rng0),
    ).toBeNull()
    expect(farkle.apply(state, 1, { type: 'roll' }, rng0)).toBeNull()

    const second = act(state, 1, { type: 'order', first: false })
    expect(second.first).toBe(0)
    expect(farkle.toAct(second)).toEqual([0])
    expect(
      farkle.apply(second, 1, { type: 'order', first: true }, rng0),
    ).toBeNull()
  })

  it('rolls on the host, lets the roller keep dice, and refuses the other player', () => {
    let state = ordered(1)
    expect(playerAt(state, 0)).toBe(1)
    expect(farkle.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()

    state = act(state, 1, { type: 'roll' }, dice(1, 2, 3, 4, 6, 6))
    expect(state.game.dice.map((d) => d.face)).toEqual([1, 2, 3, 4, 6, 6])
    expect(state.game.phase).toBe('choose')

    expect(
      farkle.apply(state, 0, { type: 'toggle', index: 0 }, rng0),
    ).toBeNull()
    state = act(state, 1, { type: 'toggle', index: 0 })
    expect(state.game.dice[0].state).toBe('chosen')

    // Banking the single 1 passes the turn to the other player.
    state = act(state, 1, { type: 'bank' })
    expect(state.game.scores).toEqual([100, 0])
    expect(farkle.toAct(state)).toEqual([0])
  })

  it('refuses to roll or bank without a scoring choice', () => {
    let state = act(ordered(), 0, { type: 'roll' }, dice(1, 2, 3, 4, 6, 6))
    expect(farkle.apply(state, 0, { type: 'bank' }, rng0)).toBeNull()
    expect(farkle.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()
    state = act(state, 0, { type: 'toggle', index: 1 }) // a lone 2
    expect(farkle.apply(state, 0, { type: 'bank' }, rng0)).toBeNull()
  })

  it('passes the turn on a farkle', () => {
    const state = act(ordered(), 0, { type: 'roll' }, dice(2, 3, 4, 6, 6, 2))
    expect(state.game.last.kind).toBe('farkle')
    expect(farkle.toAct(state)).toEqual([1])
  })

  it('rejects malformed actions', () => {
    const state = act(ordered(), 0, { type: 'roll' }, dice(1, 2, 3, 4, 6, 6))
    for (const action of [
      null,
      'roll',
      [],
      { type: 'nope' },
      { type: 'order', first: 'yes' },
      { type: 'toggle' },
      { type: 'toggle', index: 6 },
      { type: 'toggle', index: -1 },
      { type: 'toggle', index: 0.5 },
      { type: 'roll', keep: 'all' },
      { type: 'roll', keep: [0, 0] },
      { type: 'roll', keep: [7] },
      { type: 'bank', keep: [1] },
      { type: 'again' },
    ]) {
      expect(
        farkle.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('ends after the final turn, counts the win, and starts again in the same order', () => {
    // Seat 0 (player 0) is on 9,900 with a 1 to bank, which reaches the
    // target and gives player 1 a final turn.
    let state: OnlineState = {
      ...ordered(),
      game: gameOf({ faces: [1, 2, 3, 4, 6, 6], scores: [TARGET - 100, 0] }),
    }
    state = act(state, 0, { type: 'bank', keep: [0] })
    expect(state.game.leader).toBe(0)
    expect(farkle.toAct(state)).toEqual([1])

    // Player 1 farkles on their final turn.
    state = act(state, 1, { type: 'roll' }, dice(2, 3, 4, 6, 6, 2))
    expect(state.game.phase).toBe('over')
    expect(state.wins).toEqual([1, 0])
    expect(farkle.toAct(state)).toEqual([0, 1])
    expect(farkle.apply(state, 0, { type: 'roll' }, rng0)).toBeNull()

    state = act(state, 1, { type: 'again' })
    expect(state.game.phase).toBe('roll')
    expect(state.game.scores).toEqual([0, 0])
    expect(farkle.toAct(state)).toEqual([0])
    expect(state.wins).toEqual([1, 0])
  })

  it('has a computer that rolls first, plays legal moves, and leaves rematches to people', () => {
    const brain = farkle.computer!
    const fresh = farkle.init(2, rng1, {})
    expect(brain.choose(fresh, 1, 'hard', rng0)).toEqual({
      type: 'order',
      first: true,
    })

    let state = ordered(0)
    for (const difficulty of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      let s = state
      // Play a whole turn for player 0; it always ends with the turn passing.
      for (let step = 0; step < 50 && farkle.toAct(s)[0] === 0; step++) {
        const move = brain.choose(s, 0, difficulty, Math.random)
        const next = farkle.apply(s, 0, move, Math.random)
        expect(next, JSON.stringify(move)).not.toBeNull()
        s = next!
      }
      expect(farkle.toAct(s)).toEqual([1])
    }

    state = { ...state, game: { ...state.game, phase: 'over' } }
    expect(brain.choose(state, 0, 'hard', rng0)).toBeNull()
  })

  it('shows players and watchers the same table', () => {
    const state = act(ordered(), 0, { type: 'roll' }, dice(1, 5, 3, 4, 6, 6))
    expect(farkle.view(state, null)).toEqual(farkle.view(state, 0))
    expect(JSON.parse(JSON.stringify(farkle.view(state, null)))).toEqual(
      farkle.view(state, null),
    )
  })
})
