import { describe, expect, it } from 'vitest'
import { dealOf, newMatch, tileKey, type Seat } from './game'
import { dominoes, type OnlineState } from './net'

const rng0 = () => 0

/** A seeded generator, so random deals stay reproducible. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function fixed(
  first: string[],
  second: string[],
  boneyard: string[] = [],
  variant: 'block' | 'draw' = 'block',
  leader: Seat = 0,
): OnlineState {
  return {
    match: newMatch(variant, leader, dealOf(first, second, boneyard)),
  }
}

function must(state: OnlineState, player: number, action: unknown) {
  const next = dominoes.apply(state, player, action, rng0)
  if (!next) throw new Error(`${JSON.stringify(action)} refused`)
  return next
}

/**
 * Every tile key anywhere in a JSON-encoded view, leaving out the two number
 * pairs that aren't tiles: the scores and the hand sizes.
 */
function keysIn(value: unknown): Set<string> {
  const keys = new Set<string>()
  const walk = (v: unknown, key = ''): void => {
    if (key === 'scores' || key === 'counts') return
    if (Array.isArray(v)) {
      if (v.length === 2 && v.every((n) => Number.isInteger(n))) {
        keys.add(tileKey([v[0], v[1]]))
      }
      v.forEach((item) => walk(item))
    } else if (v && typeof v === 'object') {
      Object.entries(v).forEach(([k, item]) => walk(item, k))
    }
  }
  walk(JSON.parse(JSON.stringify(value)))
  return keys
}

describe('online Dominoes', () => {
  it('deals two hands of seven and offers Block or Draw', () => {
    const state = dominoes.init(2, seeded(1), { variant: 'draw' })
    expect(state.match.variant).toBe('draw')
    expect(state.match.round.hands.map((h) => h.length)).toEqual([7, 7])
    expect(state.match.round.boneyard).toHaveLength(14)
    expect(dominoes.init(2, seeded(1), {}).match.variant).toBe('block')
    expect(dominoes.options?.[0].choices.map((c) => c.id)).toEqual([
      'block',
      'draw',
    ])
  })

  it('lets only the player to move act, and takes turns', () => {
    let state = fixed(['6-6', '6-5'], ['5-4', '1-0'])
    expect(dominoes.toAct(state)).toEqual([0])
    expect(
      dominoes.apply(
        state,
        1,
        { type: 'play', tile: [5, 4], end: 'right' },
        rng0,
      ),
    ).toBeNull()
    state = must(state, 0, { type: 'play', tile: [6, 6], end: 'right' })
    expect(dominoes.toAct(state)).toEqual([1])
    // Player 1 has nothing that fits and passes.
    state = must(state, 1, { type: 'pass' })
    expect(dominoes.toAct(state)).toEqual([0])
  })

  it('refuses illegal and malformed actions', () => {
    const state = must(fixed(['6-6', '6-5'], ['5-4', '1-0']), 0, {
      type: 'play',
      tile: [6, 6],
      end: 'right',
    })
    for (const action of [
      null,
      'pass',
      { type: 'play' },
      { type: 'play', tile: [5, 4], end: 'left' }, // doesn't fit six
      { type: 'play', tile: [6, 5], end: 'left' }, // not theirs
      { type: 'play', tile: [7, 1], end: 'left' },
      { type: 'play', tile: [1.5, 1], end: 'left' },
      { type: 'play', tile: [1, 0], end: 'middle' },
      { type: 'draw' }, // Block game
      { type: 'next' },
      { type: 'again' },
      { type: 'cheat' },
    ]) {
      expect(
        dominoes.apply(state, 1, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
    // Passing while holding a tile that fits is refused too.
    const holding = fixed(['6-6'], ['6-1'])
    const led = must(holding, 0, { type: 'play', tile: [6, 6], end: 'right' })
    expect(dominoes.apply(led, 1, { type: 'pass' }, rng0)).toBeNull()
  })

  it('accepts a tile written either way round', () => {
    const state = fixed(['6-5'], ['5-4'])
    expect(
      dominoes.apply(
        state,
        0,
        { type: 'play', tile: [5, 6], end: 'left' },
        rng0,
      ),
    ).not.toBeNull()
  })

  it('draws in the Draw game, and names the drawn tile only to its drawer', () => {
    let state = fixed(['6-6', '0-0'], ['5-4', '1-1'], ['3-2'], 'draw')
    state = must(state, 0, { type: 'play', tile: [6, 6], end: 'right' })
    state = must(state, 1, { type: 'draw' })
    expect(dominoes.view(state, 1).last).toEqual({
      seat: 1,
      kind: 'draw',
      tile: [3, 2],
    })
    expect(dominoes.view(state, 0).last).toEqual({
      seat: 1,
      kind: 'draw',
      tile: null,
    })
    expect(dominoes.view(state, null).last).toEqual({
      seat: 1,
      kind: 'draw',
      tile: null,
    })
  })

  it("never shows another player's tiles or the boneyard during a hand", () => {
    const state = dominoes.init(2, seeded(7), {})
    const { hands, boneyard } = state.match.round
    for (const viewer of [0, 1, null] as const) {
      const seen = keysIn(dominoes.view(state, viewer))
      const mine = viewer === null ? [] : hands[viewer].map(tileKey)
      const others = [
        ...(viewer === null
          ? [...hands[0], ...hands[1]]
          : hands[viewer === 0 ? 1 : 0]),
        ...boneyard,
      ].map(tileKey)
      for (const key of others) {
        expect(seen.has(key), `viewer ${viewer} sees ${key}`).toBe(false)
      }
      for (const key of mine) expect(seen.has(key)).toBe(true)
    }
    const view = dominoes.view(state, 0)
    expect(view.counts).toEqual([7, 7])
    expect(view.boneyard).toBe(14)
    expect(view.shown).toBeNull()
    expect(dominoes.view(state, null).hand).toBeNull()
  })

  it('offers moves only to the player whose turn it is', () => {
    const state = fixed(['6-6', '6-5'], ['5-4', '1-0'])
    expect(dominoes.view(state, 0).moves?.plays).toHaveLength(2)
    expect(dominoes.view(state, 1).moves).toBeNull()
    expect(dominoes.view(state, null).moves).toBeNull()
  })

  it('scores a domino, shows both hands, and deals the next hand on request', () => {
    let state = fixed(['6-6'], ['5-4', '1-0'])
    state = must(state, 0, { type: 'play', tile: [6, 6], end: 'right' })
    expect(state.match.scores).toEqual([10, 0])
    expect(dominoes.toAct(state)).toEqual([0, 1])
    expect(dominoes.view(state, null).shown).toEqual([
      [],
      [
        [5, 4],
        [1, 0],
      ],
    ])
    // The computer leaves the next hand to the people.
    expect(dominoes.computer!.choose(state, 1, 'hard', rng0)).toBeNull()
    expect(
      dominoes.apply(
        state,
        1,
        { type: 'play', tile: [5, 4], end: 'left' },
        rng0,
      ),
    ).toBeNull()

    state = must(state, 1, { type: 'next' })
    expect(state.match.roundNumber).toBe(2)
    expect(state.match.round.result).toBeNull()
    // The winner of the hand leads the next.
    expect(dominoes.toAct(state)).toEqual([0])
    expect(state.match.scores).toEqual([10, 0])
  })

  it('ends the match at the target and starts afresh on Play Again', () => {
    let state = fixed(['6-6'], ['6-5', '5-5', '4-4', '3-3', '6-4', '6-3'])
    state = { match: { ...state.match, scores: [95, 0] } }
    state = must(state, 0, { type: 'play', tile: [6, 6], end: 'right' })
    expect(state.match.winner).toBe(0)
    expect(dominoes.apply(state, 0, { type: 'next' }, rng0)).toBeNull()
    state = dominoes.apply(state, 1, { type: 'again' }, seeded(3))!
    expect(state.match.scores).toEqual([0, 0])
    expect(state.match.winner).toBeNull()
    expect(state.match.round.hands[0]).toHaveLength(7)
  })

  it('has a computer that plays a whole hand legally at every level', () => {
    const brain = dominoes.computer!
    for (const level of brain.difficulties) {
      const rng = seeded(11)
      let state = dominoes.init(2, rng, { variant: 'draw' })
      let moves = 0
      while (!state.match.round.result && moves < 200) {
        const seat = dominoes.toAct(state)[0]
        const action = brain.choose(state, seat, level.id, rng)
        const next = dominoes.apply(state, seat, action, rng)
        expect(next, `${level.id}: ${JSON.stringify(action)}`).not.toBeNull()
        state = next!
        moves++
      }
      expect(state.match.round.result).not.toBeNull()
    }
  })

  it('has JSON-safe views', () => {
    const state = dominoes.init(2, seeded(5), {})
    const view = dominoes.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
