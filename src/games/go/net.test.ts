import { describe, expect, it } from 'vitest'
import { parseCoordinate } from './board'
import { KO } from './fixtures'
import { currentCount } from './game'
import { go, revive, type OnlineState } from './net'

const rng0 = () => 0
const rng1 = () => 0.99

const at = (name: string, size = 9) => parseCoordinate(size, name)

/** Player 0 holds Black unless told otherwise. */
function seated(
  tossWinner = 0,
  side: 'black' | 'white' = 'black',
  size = '9',
): OnlineState {
  const state = go.init(2, tossWinner === 0 ? rng0 : rng1, { size })
  return go.apply(state, tossWinner, { type: 'side', side }, rng0)!
}

/** Plays "E5 pass D4"-style lists, Black (player 0) first, alternating. */
function play(state: OnlineState, moves: string): OnlineState {
  for (const text of moves.split(' ')) {
    const player = state.game.turn === 'black' ? 0 : 1
    const action =
      text === 'pass'
        ? { type: 'pass' }
        : { type: 'place', point: at(text, state.game.size) }
    const next = go.apply(state, player, action, rng0)
    if (!next) throw new Error(`player ${player} can't play ${text}`)
    state = next
  }
  return state
}

describe('online go', () => {
  it('seats two players, and offers both board sizes in the lobby', () => {
    expect(go.seats).toEqual({ min: 2, max: 2 })
    expect(go.options).toEqual([
      {
        id: 'size',
        label: 'Board size',
        choices: [
          { id: '9', label: '9 × 9' },
          { id: '13', label: '13 × 13' },
        ],
      },
    ])
    expect(go.init(2, rng0, { size: '9' }).game.size).toBe(9)
    expect(go.init(2, rng0, { size: '13' }).game.size).toBe(13)
    // Anything else falls back to the default.
    expect(go.init(2, rng0, { size: '19' }).game.size).toBe(9)
    expect(go.init(2, rng0, {}).game.size).toBe(9)
  })

  it('lets only the toss winner pick a colour, and Black moves first', () => {
    const state = go.init(2, rng1, { size: '9' })
    expect(state.tossWinner).toBe(1)
    expect(go.toAct(state)).toEqual([1])
    expect(go.apply(state, 0, { type: 'side', side: 'black' }, rng0)).toBeNull()

    const next = go.apply(state, 1, { type: 'side', side: 'white' }, rng0)!
    expect(next.sides).toEqual(['black', 'white'])
    // Player 1 chose White, so player 0 opens.
    expect(go.toAct(next)).toEqual([0])
    expect(go.apply(next, 1, { type: 'side', side: 'black' }, rng0)).toBeNull()
  })

  it('takes turns, and refuses out of turn, occupied, suicide and repeating moves', () => {
    const fresh = go.init(2, rng0, { size: '9' })
    expect(go.apply(fresh, 0, { type: 'place', point: 0 }, rng0)).toBeNull()

    let state = play(seated(), 'E5')
    expect(go.toAct(state)).toEqual([1])
    // Black again, out of turn; White on Black's stone.
    expect(
      go.apply(state, 0, { type: 'place', point: at('D4') }, rng0),
    ).toBeNull()
    expect(
      go.apply(state, 1, { type: 'place', point: at('E5') }, rng0),
    ).toBeNull()

    // Ko: after Black takes at F5, White may not retake at E5 straight away.
    state = play(seated(), `${KO} F5`)
    expect(go.toAct(state)).toEqual([1])
    expect(
      go.apply(state, 1, { type: 'place', point: at('E5') }, rng0),
    ).toBeNull()
    expect(go.view(state, 1).game.repeats).toEqual([at('E5')])
  })

  it('rejects malformed actions', () => {
    const state = seated()
    for (const action of [
      null,
      'place',
      42,
      { type: 'place' },
      { type: 'place', point: -1 },
      { type: 'place', point: 81 },
      { type: 'place', point: 4.5 },
      { type: 'place', point: 'E5' },
      { type: 'side', side: 'red' },
      { type: 'mark', point: at('E5') },
      { type: 'accept' },
      { type: 'resume' },
      { type: 'again' },
      { type: 'move', from: 1, to: 2 },
    ]) {
      expect(
        go.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('accepts points across the whole of a 13 × 13 board', () => {
    const state = seated(0, 'black', '13')
    const corner = at('N1', 13)
    expect(corner).toBe(168)
    expect(
      go.apply(state, 0, { type: 'place', point: corner }, rng0),
    ).not.toBeNull()
  })

  it('ends on resignation, and lets either player start again', () => {
    const state = go.apply(play(seated(), 'E5'), 1, { type: 'resign' }, rng0)!
    expect(state.game.result).toEqual({ kind: 'resign', winner: 'black' })
    expect(go.toAct(state)).toEqual([0, 1])
    expect(go.apply(state, 0, { type: 'place', point: 0 }, rng0)).toBeNull()

    const again = go.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.game.phase).toBe('play')
    expect(again.game.points.every((p) => p === null)).toBe(true)
    expect(again.sides).toEqual(['black', 'white'])
    expect(go.toAct(again)).toEqual([0])
  })

  it('scores only once both players accept the same marking', () => {
    let state = play(seated(), 'E5 D5 pass pass')
    expect(state.game.phase).toBe('marking')
    expect(go.toAct(state)).toEqual([0, 1])
    // Placing and passing are over until play resumes.
    expect(go.apply(state, 0, { type: 'pass' }, rng0)).toBeNull()

    state = go.apply(state, 0, { type: 'accept' }, rng0)!
    expect(state.accepted).toEqual([true, false])
    expect(go.apply(state, 0, { type: 'accept' }, rng0)).toBeNull()

    // White changes the marking of Black's stone: both acceptances are taken
    // back.
    const wasDead = state.game.dead.has(at('E5'))
    state = go.apply(state, 1, { type: 'mark', point: at('E5') }, rng0)!
    expect(state.accepted).toEqual([false, false])
    expect(state.game.dead.has(at('E5'))).toBe(!wasDead)
    // An empty point has nothing to mark.
    expect(
      go.apply(state, 1, { type: 'mark', point: at('A1') }, rng0),
    ).toBeNull()

    state = go.apply(state, 1, { type: 'accept' }, rng0)!
    state = go.apply(state, 0, { type: 'accept' }, rng0)!
    expect(state.game.phase).toBe('over')
    expect(state.game.result).toMatchObject({ kind: 'count' })
    expect(go.toAct(state)).toEqual([0, 1])
  })

  it('lets either player resume play from marking', () => {
    let state = play(seated(), 'E5 pass pass')
    state = go.apply(state, 0, { type: 'accept' }, rng0)!
    state = go.apply(state, 1, { type: 'resume' }, rng0)!
    expect(state.game.phase).toBe('play')
    expect(state.accepted).toEqual([false, false])
    // The turn carries on from the second pass, which was Black's: White to
    // move.
    expect(go.toAct(state)).toEqual([1])
  })

  it('has a computer that picks a colour, plays legally, judges the marking, and leaves rematches to people', () => {
    const brain = go.computer!
    expect(brain.difficulties.map((d) => d.id)).toEqual([
      'very-easy',
      'easy',
      'medium',
      'hard',
    ])
    const fresh = go.init(2, rng1, { size: '9' })
    expect(brain.choose(fresh, 1, 'easy', rng0)).toEqual({
      type: 'side',
      side: 'black',
    })

    const state = play(seated(), 'E5')
    for (const level of brain.difficulties) {
      const action = brain.choose(state, 1, level.id, rng0)
      expect(go.apply(state, 1, action, rng0), level.id).not.toBeNull()
    }

    // Marking: it accepts the suggested marking, and won't accept twice.
    const marking = play(seated(), 'E5 D5 pass pass')
    expect(brain.choose(marking, 1, 'easy', rng0)).toEqual({ type: 'accept' })
    const accepted = go.apply(marking, 1, { type: 'accept' }, rng0)!
    expect(brain.choose(accepted, 1, 'easy', rng0)).toBeNull()
    // Its own living stone marked dead: it plays on instead.
    const wronged = go.apply(
      marking,
      0,
      { type: 'mark', point: at('D5') },
      rng0,
    )!
    expect(brain.choose(wronged, 1, 'easy', rng0)).toEqual({ type: 'resume' })

    const over = go.apply(state, 1, { type: 'resign' }, rng0)!
    expect(brain.choose(over, 1, 'hard', rng0)).toBeNull()
  })

  it('shows watchers the same board as the players, as plain data the screen can count', () => {
    let state = play(seated(), 'E5 D5 pass pass')
    state = go.apply(state, 1, { type: 'mark', point: at('E5') }, rng0)!
    const view = go.view(state, null)
    expect(view).toEqual(go.view(state, 0))
    const wire = JSON.parse(JSON.stringify(view))
    expect(wire).toEqual(view)
    expect(wire.game.dead).toEqual([...state.game.dead])

    const game = revive(wire.game)
    expect(game.dead).toEqual(state.game.dead)
    expect(currentCount(game)).toEqual(currentCount(state.game))
  })
})
