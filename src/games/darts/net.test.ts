import { describe, expect, it } from 'vitest'
import { targetPoint } from './board'
import { darts, nextThrower, type OnlineState } from './net'
import { SWAY_LOOP } from './throwing'

/**
 * A random stream that makes the host's landing scatter vanish: the
 * Box-Muller transform of (u = 1 - 0, v = 0.25) is cos(pi / 2) = 0, so every
 * dart lands exactly where it was aimed (at sway step 0, no sway).
 */
const still = () => {
  let i = 0
  return () => (i++ % 2 === 0 ? 0 : 0.25)
}

const rng0 = () => 0
const rng1 = () => 0.99

function start(
  options: Record<string, string> = { start: '501', legs: '1' },
  starter: 0 | 1 = 0,
): OnlineState {
  return darts.init(2, starter === 0 ? rng0 : rng1, options)
}

function at(target: Parameters<typeof targetPoint>[0]) {
  const p = targetPoint(target)
  return { type: 'throw', x: p.x, y: p.y, t: 0 }
}

function throwAll(
  state: OnlineState,
  ...targets: Parameters<typeof targetPoint>[0][]
): OnlineState {
  for (const target of targets) {
    const player = nextThrower(state)!
    const next = darts.apply(state, player, at(target), still())
    if (!next) throw new Error(`player ${player} can't throw at ${target}`)
    state = next
  }
  return state
}

describe('online Darts', () => {
  it('takes the starting score and match length from the lobby', () => {
    const state = start({ start: '301', legs: '3' })
    expect(state.match.options).toEqual({ start: 301, legsToWin: 3 })
    expect(state.match.leg.remaining).toEqual([301, 301])
  })

  it('falls back on the defaults for unknown options', () => {
    expect(start({ start: '9', legs: 'x' }).match.options).toEqual({
      start: 501,
      legsToWin: 1,
    })
  })

  it('lets the host coin pick who throws first', () => {
    expect(darts.toAct(start(undefined, 0))).toEqual([0])
    expect(darts.toAct(start(undefined, 1))).toEqual([1])
  })

  it('scores a dart where it lands, and keeps the turn for three darts', () => {
    let state = throwAll(start(), 'T20')
    expect(state.match.leg.remaining).toEqual([441, 501])
    expect(state.last?.dart.hit.label).toBe('Treble 20')
    expect(state.last?.outcome).toBe('continue')
    expect(state.seq).toBe(1)
    expect(darts.toAct(state)).toEqual([0])

    state = throwAll(state, 'T20', 'T20')
    expect(state.match.leg.remaining).toEqual([321, 501])
    expect(state.last?.outcome).toBe('visit-over')
    // The finished visit stays on the board until the next dart.
    expect(state.match.leg.darts).toHaveLength(3)
    expect(darts.toAct(state)).toEqual([1])
  })

  it('refuses throws out of turn', () => {
    const state = start()
    expect(darts.apply(state, 1, at('T20'), still())).toBeNull()
    const after = throwAll(state, 'T20', 'T20', 'T20')
    expect(darts.apply(after, 0, at('T20'), still())).toBeNull()
  })

  it('passes the turn on the next dart, clearing the board', () => {
    const state = throwAll(start(), 'T20', 'T20', 'T20', 'S5')
    expect(state.match.leg.toThrow).toBe(1)
    expect(state.match.leg.darts).toHaveLength(1)
    expect(state.match.leg.remaining).toEqual([321, 496])
  })

  it('adds the sway and the landing scatter on the host', () => {
    const state = start()
    // Sway step 37 is well off centre, so the same aim lands elsewhere.
    const swayed = darts.apply(state, 0, { ...at('bull'), t: 37 }, still())!
    expect(swayed.last!.dart.at).not.toEqual(targetPoint('bull'))
    // A random stream that doesn't cancel scatters the dart too.
    const scattered = darts.apply(state, 0, at('bull'), () => 0.3)!
    expect(scattered.last!.dart.at).not.toEqual(targetPoint('bull'))
  })

  it('rejects malformed throws', () => {
    const state = start()
    for (const action of [
      null,
      'throw',
      { type: 'throw' },
      { type: 'throw', x: 0, y: 0 },
      { type: 'throw', x: '0', y: 0, t: 0 },
      { type: 'throw', x: Number.NaN, y: 0, t: 0 },
      { type: 'throw', x: Infinity, y: 0, t: 0 },
      { type: 'throw', x: 0, y: 300, t: 0 },
      { type: 'throw', x: 0, y: 0, t: -1 },
      { type: 'throw', x: 0, y: 0, t: 1.5 },
      { type: 'throw', x: 0, y: 0, t: SWAY_LOOP },
      { type: 'again' },
      { type: 'dance' },
    ]) {
      expect(
        darts.apply(state, 0, action, still()),
        JSON.stringify(action),
      ).toBeNull()
    }
  })

  it('busts back to the visit start', () => {
    let state = start({ start: '301', legs: '1' })
    // 301 → 121 for player 0, and player 1 throws three misses each visit.
    state = throwAll(state, 'T20', 'T20', 'T20')
    state = throwAll(state, 'S1', 'S1', 'S1')
    state = throwAll(state, 'T20', 'T20')
    expect(state.last?.outcome).toBe('bust')
    expect(state.match.leg.remaining[0]).toBe(121)
  })

  it('wins a leg on a double, starts the next one, then the match', () => {
    let state = start({ start: '301', legs: '2' })
    // 301: T20 T20 T20 (121), T20 T19 (4) ... finish on D2.
    state = throwAll(state, 'T20', 'T20', 'T20')
    state = throwAll(state, 'S1', 'S1', 'S1')
    state = throwAll(state, 'T20', 'S19', 'S20')
    expect(state.match.leg.remaining[0]).toBe(22)
    state = throwAll(state, 'S1', 'S1', 'S1')
    state = throwAll(state, 'D11')
    expect(state.last?.outcome).toBe('leg')
    expect(state.match.legsWon).toEqual([1, 0])
    // The other side throws first in the next leg.
    expect(darts.toAct(state)).toEqual([1])

    state = throwAll(state, 'S1')
    expect(state.match.leg.remaining).toEqual([301, 300])
  })

  it('ends the match, then lets either player start again', () => {
    let state = start({ start: '301', legs: '1' })
    state = throwAll(state, 'T20', 'T20', 'T20')
    state = throwAll(state, 'S1', 'S1', 'S1')
    state = throwAll(state, 'T20', 'S19', 'S20')
    state = throwAll(state, 'S1', 'S1', 'S1')
    state = throwAll(state, 'D11')
    expect(state.match.winner).toBe(0)
    expect(state.last?.outcome).toBe('match')
    expect(darts.toAct(state)).toEqual([0, 1])
    expect(darts.apply(state, 0, at('T20'), still())).toBeNull()

    const again = darts.apply(state, 1, { type: 'again' }, rng0)!
    expect(again.match.winner).toBeNull()
    expect(again.match.leg.remaining).toEqual([301, 301])
    expect(again.match.leg.toThrow).toBe(0)
    expect(again.last).toBeNull()
    expect(again.seq).toBeGreaterThan(state.seq)
  })

  it('throws for the computer, and the host accepts it', () => {
    let state = start()
    for (const difficulty of ['very-easy', 'easy', 'medium', 'hard'] as const) {
      for (let i = 0; i < 6; i++) {
        const player = nextThrower(state)!
        const action = darts.computer!.choose(
          state,
          player,
          difficulty,
          Math.random,
        )
        const next = darts.apply(state, player, action, Math.random)
        expect(next, JSON.stringify(action)).not.toBeNull()
        state = next!
        if (state.match.winner !== null) break
      }
    }
  })

  it('aims the computer at a finishing double', () => {
    let state = start({ start: '301', legs: '1' })
    state = throwAll(state, 'T20', 'T20', 'T20')
    state = throwAll(state, 'S1', 'S1', 'S1')
    state = throwAll(state, 'T20', 'S19', 'S20')
    state = throwAll(state, 'S1', 'S1', 'S1')
    // 22 left: the hard computer aims at double 11 and, with no scatter, hits.
    const action = darts.computer!.choose(state, 0, 'hard', still()) as {
      x: number
      y: number
    }
    const d11 = targetPoint('D11')
    expect(action.x).toBeCloseTo(d11.x)
    expect(action.y).toBeCloseTo(d11.y)
  })

  it('shows watchers everything, since nothing is hidden', () => {
    const state = throwAll(start(), 'T20')
    expect(darts.view(state, null)).toEqual(state)
    expect(JSON.parse(JSON.stringify(darts.view(state, null)))).toEqual(state)
  })
})
