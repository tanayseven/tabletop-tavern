import { describe, expect, it } from 'vitest'
import { soloNetGame, type SoloRules } from './solo'
import { seededRng } from '../../games/shared/random'

/**
 * A toy puzzle: reach `target` by adding 1 or 2. Each board's target is
 * random, so the same seed shows up as the same target on every board, and a
 * "luck" move adds a random 0–2 from the board's stream.
 */
interface Count {
  at: number
  target: number
  lost: boolean
}

const counting: SoloRules<Count> = {
  init: (rng) => ({ at: 0, target: 3 + Math.floor(rng() * 5), lost: false }),
  apply(state, action, rng) {
    if (action === 'give-up') return { ...state, lost: true }
    if (action === 'luck')
      return { ...state, at: state.at + Math.floor(rng() * 3) }
    if (action !== 1 && action !== 2) return null
    return { ...state, at: Math.min(state.target, state.at + action) }
  },
  progress: (state) => state.at / state.target,
  finished: (state) =>
    state.lost ? 'lost' : state.at >= state.target ? 'won' : null,
}

const game = soloNetGame(counting)
const rng = seededRng(42)

describe('soloNetGame', () => {
  it('offers race and co-op, race first', () => {
    expect(game.options?.[0].id).toBe('mode')
    expect(game.options?.[0].choices.map((c) => c.id)).toEqual(['race', 'coop'])
  })

  it('gives every racer the same puzzle on a board of their own', () => {
    const state = game.init(3, rng, { mode: 'race' })
    const views = [0, 1, 2].map((p) => game.view(state, p))
    const targets = views.map((v) => (v.board as Count).target)
    expect(new Set(targets).size).toBe(1)
    expect(views.map((v) => v.boardOf)).toEqual([0, 1, 2])
    expect(game.toAct(state)).toEqual([0, 1, 2])
  })

  it('keeps each racer’s moves on their own board', () => {
    let state = game.init(2, rng, { mode: 'race' })
    state = game.apply(state, 1, 2, rng)!
    expect((game.view(state, 0).board as Count).at).toBe(0)
    expect((game.view(state, 1).board as Count).at).toBe(2)
    expect(game.apply(state, 0, 'nonsense', rng)).toBeNull()
  })

  it('gives racers the same luck for the same moves', () => {
    let state = game.init(2, rng, { mode: 'race' })
    state = game.apply(state, 0, 'luck', rng)!
    state = game.apply(state, 1, 'luck', rng)!
    expect((game.view(state, 0).board as Count).at).toBe(
      (game.view(state, 1).board as Count).at,
    )
  })

  it('ranks racers by when they finish, and ends when everyone has', () => {
    let state = game.init(3, seededRng(7), { mode: 'race' })
    const target = (game.view(state, 0).board as Count).target
    const finish = (player: number) => {
      for (let i = 0; i < target; i++)
        state = game.apply(state, player, 1, rng)!
    }
    finish(2)
    finish(0)
    expect(game.toAct(state)).toEqual([1])
    // A finished board takes no more moves.
    expect(game.apply(state, 2, 1, rng)).toBeNull()
    state = game.apply(state, 1, 'give-up', rng)!
    const view = game.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings.map((s) => [s.result, s.place])).toEqual([
      ['won', 2],
      ['lost', null],
      ['won', 1],
    ])
  })

  it('shows watchers the leader’s board in a race', () => {
    let state = game.init(2, rng, { mode: 'race' })
    state = game.apply(state, 1, 2, rng)!
    expect(game.view(state, null).boardOf).toBe(1)
  })

  it('shares one board in co-op, and lets everyone act until it is over', () => {
    let state = game.init(3, rng, { mode: 'coop' })
    expect(game.toAct(state)).toEqual([0, 1, 2])
    state = game.apply(state, 0, 1, rng)!
    state = game.apply(state, 2, 1, rng)!
    const view = game.view(state, 1)
    expect((view.board as Count).at).toBe(2)
    expect(view.boardOf).toBeNull()
    expect(
      view.standings.every((s) => s.progress === view.standings[0].progress),
    ).toBe(true)
    while (!game.view(state, 0).over) state = game.apply(state, 1, 2, rng)!
    expect(game.toAct(state)).toEqual([])
  })
})
