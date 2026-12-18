import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { DIRECTIONS, gameOf, slide, type Cell, type Game } from './game'
import { bestTile, mergeTiles as net, parse, towardsTarget } from './net'

const rng = seededRng(5)
type State = ReturnType<typeof net.init>

const boardOf = (state: State, player: number | null) =>
  net.view(state, player).board as Game

/** Puts a rigged position on some boards. */
function rig(state: State, cells: Cell[], boards: number[]): State {
  const s = state as unknown as { boards: Game[] }
  for (const b of boards) s.boards[b] = gameOf(cells)
  return state
}

/** A direction that changes the board. */
const legal = (game: Game) =>
  DIRECTIONS.find((d) => slide(game.cells, d).changed)!

const _ = null
// Two 1024s side by side: sliding left makes 2048.
const NEARLY_WON: Cell[] = [
  1024,
  1024,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  _,
  2,
]
// Full and stuck except for one pair: sliding left or right merges the 2s
// and leaves no move.
const NEARLY_LOST: Cell[] = [
  2, 2, 8, 16, 32, 64, 128, 256, 4, 8, 16, 32, 64, 128, 256, 512,
]

describe('Merge Tiles online', () => {
  it('offers race and co-op and nothing else', () => {
    expect(net.options?.map((o) => o.id)).toEqual(['mode'])
  })

  it('starts every racer on the same board', () => {
    const state = net.init(3, rng, { mode: 'race' })
    const cells = [0, 1, 2].map((p) => boardOf(state, p).cells)
    expect(cells[1]).toEqual(cells[0])
    expect(cells[2]).toEqual(cells[0])
    expect(cells[0].filter((c) => c !== null)).toHaveLength(2)
  })

  it('gives racers the same new tiles for the same moves', () => {
    let state = net.init(2, rng, { mode: 'race' })
    for (let i = 0; i < 5; i++) {
      const direction = legal(boardOf(state, 0))
      state = net.apply(state, 0, { type: 'slide', direction }, rng)!
      state = net.apply(state, 1, { type: 'slide', direction }, rng)!
    }
    expect(boardOf(state, 1).cells).toEqual(boardOf(state, 0).cells)
    expect(boardOf(state, 0).moves).toBe(5)
  })

  it('refuses malformed moves and moves that change nothing', () => {
    let state = net.init(1, rng, { mode: 'race' })
    for (const bad of [
      undefined,
      'left',
      { type: 'slide' },
      { type: 'slide', direction: 'diagonal' },
      { type: 'move', direction: 'left' },
    ]) {
      expect(net.apply(state, 0, bad, rng)).toBeNull()
    }
    state = rig(state, [2, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _], [0])
    expect(
      net.apply(state, 0, { type: 'slide', direction: 'left' }, rng),
    ).toBeNull()
    expect(parse({ type: 'slide', direction: 'up' })).toEqual({
      type: 'slide',
      direction: 'up',
    })
  })

  it('measures progress in doublings towards 2048', () => {
    expect(towardsTarget(gameOf(Array<Cell>(16).fill(null)))).toBe(0)
    expect(towardsTarget(gameOf([2, ...Array<Cell>(15).fill(null)]))).toBe(0)
    expect(towardsTarget(gameOf(NEARLY_WON))).toBeCloseTo(0.9)
    expect(bestTile(gameOf(NEARLY_LOST))).toBe(512)
  })

  it('wins on the first 2048, and that board takes no more moves', () => {
    let state = rig(net.init(2, rng, { mode: 'race' }), NEARLY_WON, [0, 1])
    state = net.apply(state, 1, { type: 'slide', direction: 'left' }, rng)!
    expect(net.view(state, 1).standings[1]).toMatchObject({
      result: 'won',
      place: 1,
      progress: 1,
    })
    expect(net.toAct(state)).toEqual([0])
    expect(
      net.apply(state, 1, { type: 'slide', direction: 'down' }, rng),
    ).toBeNull()
  })

  it('loses when no move is left', () => {
    let state = rig(net.init(2, rng, { mode: 'race' }), NEARLY_LOST, [0])
    state = net.apply(state, 0, { type: 'slide', direction: 'left' }, rng)!
    expect(boardOf(state, 0).phase).toBe('over')
    expect(net.view(state, 0).standings[0]).toMatchObject({
      result: 'lost',
      place: null,
    })
    expect(net.toAct(state)).toEqual([1])
  })

  it('shares one board in co-op', () => {
    let state = net.init(2, rng, { mode: 'coop' })
    const direction = legal(boardOf(state, 0))
    state = net.apply(state, 1, { type: 'slide', direction }, rng)!
    expect(boardOf(state, 0)).toEqual(boardOf(state, 1))
    expect(boardOf(state, 0).moves).toBe(1)
    state = rig(state, NEARLY_WON, [0])
    state = net.apply(state, 0, { type: 'slide', direction: 'left' }, rng)!
    const view = net.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings[0].result).toBe('won')
  })

  it('sends views that survive JSON', () => {
    let state = net.init(1, rng, { mode: 'race' })
    const direction = legal(boardOf(state, 0))
    state = net.apply(state, 0, { type: 'slide', direction }, rng)!
    const view = net.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
