import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { arrowTarget, isSolved, solvedTiles, type Game } from './game'
import { fifteenPuzzle as net, parse, tilesHome } from './net'

const rng = seededRng(1)

const boardOf = (state: ReturnType<typeof net.init>, player: number) =>
  net.view(state, player).board as Game

/** One slide from home: the 15 sits in the space's place. */
function nearlySolved(state: ReturnType<typeof net.init>, boards: number[]) {
  const tiles = solvedTiles()
  ;[tiles[14], tiles[15]] = [tiles[15], tiles[14]]
  const s = state as unknown as { boards: Game[] }
  for (const b of boards) s.boards[b] = { ...s.boards[b], tiles }
  return state
}

describe('Fifteen Puzzle online', () => {
  it('offers race, co-op and the three difficulties', () => {
    expect(net.options?.map((o) => o.id)).toEqual(['mode', 'level'])
    expect(net.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('deals every racer the same puzzle at the chosen level', () => {
    const state = net.init(3, rng, { mode: 'race', level: 'hard' })
    const boards = [0, 1, 2].map((p) => boardOf(state, p))
    expect(boards[0].level).toBe('hard')
    expect(boards[1].tiles).toEqual(boards[0].tiles)
    expect(boards[2].tiles).toEqual(boards[0].tiles)
    expect(isSolved(boards[0].tiles)).toBe(false)
  })

  it('falls back to Easy for an unknown level', () => {
    const state = net.init(1, rng, { mode: 'race', level: 'impossible' })
    expect(boardOf(state, 0).level).toBe('easy')
  })

  it('refuses malformed and illegal moves', () => {
    const state = net.init(1, rng, { mode: 'race', level: 'easy' })
    const tiles = boardOf(state, 0).tiles
    const space = tiles.indexOf(null)
    for (const bad of [
      null,
      'tap',
      { type: 'tap' },
      { type: 'tap', index: 16 },
      { type: 'tap', index: -1 },
      { type: 'tap', index: 1.5 },
      { type: 'arrow', direction: 'sideways' },
      { type: 'tap', index: space },
    ]) {
      expect(net.apply(state, 0, bad, rng)).toBeNull()
    }
    expect(parse({ type: 'arrow', direction: 'up' })).toEqual({
      type: 'arrow',
      direction: 'up',
    })
  })

  it('slides on a tap or an arrow, on your own board only', () => {
    let state = net.init(2, rng, { mode: 'race', level: 'medium' })
    const before = boardOf(state, 1).tiles
    const direction = (['left', 'right', 'up', 'down'] as const).find(
      (d) => arrowTarget(before, d) !== null,
    )!
    state = net.apply(state, 1, { type: 'arrow', direction }, rng)!
    expect(boardOf(state, 1).moves).toBe(1)
    expect(boardOf(state, 0).tiles).toEqual(before)
    const target = arrowTarget(boardOf(state, 0).tiles, direction)!
    state = net.apply(state, 0, { type: 'tap', index: target }, rng)!
    expect(boardOf(state, 0).tiles).toEqual(boardOf(state, 1).tiles)
  })

  it('measures progress as tiles at home', () => {
    const state = nearlySolved(
      net.init(1, rng, { mode: 'race', level: 'easy' }),
      [0],
    )
    expect(tilesHome(boardOf(state, 0))).toBe(14)
    expect(net.view(state, 0).standings[0].progress).toBeCloseTo(14 / 15)
  })

  it('wins the race for whoever solves first, then takes no more moves', () => {
    let state = nearlySolved(
      net.init(2, rng, { mode: 'race', level: 'easy' }),
      [0, 1],
    )
    state = net.apply(state, 1, { type: 'tap', index: 15 }, rng)!
    const view = net.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      result: 'won',
      place: 1,
      progress: 1,
    })
    expect(net.toAct(state)).toEqual([0])
    expect(
      net.apply(state, 1, { type: 'arrow', direction: 'right' }, rng),
    ).toBeNull()
  })

  it('shares one board in co-op', () => {
    let state = net.init(2, rng, { mode: 'coop', level: 'easy' })
    const target = (['left', 'right', 'up', 'down'] as const)
      .map((d) => arrowTarget(boardOf(state, 0).tiles, d))
      .find((i) => i !== null)!
    state = net.apply(state, 1, { type: 'tap', index: target }, rng)!
    expect(boardOf(state, 0)).toEqual(boardOf(state, 1))
    expect(boardOf(state, 0).moves).toBeGreaterThan(0)
    state = nearlySolved(state, [0])
    state = net.apply(state, 0, { type: 'tap', index: 15 }, rng)!
    const view = net.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings[0].result).toBe('won')
    expect(net.toAct(state)).toEqual([])
  })

  it('sends views that survive JSON', () => {
    const state = net.init(2, rng, { mode: 'race', level: 'easy' })
    const view = net.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
