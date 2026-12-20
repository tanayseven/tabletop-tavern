import { describe, expect, it } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { arrange } from './fixtures'
import { gameOf, pairsAvailable, type Game } from './game'
import { geometryOf, placeAt, type Faces } from './layout'
import { mahjongSolitaire as net, type Board } from './net'
import { seededRng } from '../shared/random'

type State = ReturnType<typeof net.init>

const rng = seededRng(1)

function start(
  players: number,
  mode: 'race' | 'coop',
  options: Record<string, string> = {},
): State {
  return net.init(players, seededRng(99), {
    mode,
    layout: 'teacup',
    deal: 'winnable',
    ...options,
  })
}

/** Puts a prepared game on every board, for positions a deal won't give. */
function withGame(state: State, game: Game): State {
  const internal = state as unknown as { boards: Board[] }
  return {
    ...state,
    boards: internal.boards.map(() => ({ game, gaveUp: false })),
  } as State
}

const board = (state: State, player: number | null) =>
  net.view(state, player) as SoloView<Board>

const at = (x: number, y: number, z: number) =>
  placeAt(geometryOf('teacup'), x, y, z)

/** Two free Bamboo 5s and nothing else: one pair from a win. */
function lastPair(): Game {
  const faces: (Faces[number] | null)[] = Array(geometryOf('teacup').size).fill(
    null,
  )
  faces[at(0, 2, 0)] = 'b5'
  faces[at(5, 2, 0)] = 'b5'
  return gameOf('teacup', 'random', faces)
}

const firstPair = (state: State, player: number) => {
  const [a, b] = pairsAvailable(board(state, player).board.game)[0]
  return { type: 'pair', a, b }
}

describe('mahjong solitaire online', () => {
  it('offers the mode, then the layout and the deal', () => {
    expect(net.options?.map((o) => o.id)).toEqual(['mode', 'layout', 'deal'])
  })

  it('deals every racer the same table, in the chosen layout', () => {
    const state = start(3, 'race', { layout: 'lantern' })
    const faces = [0, 1, 2].map((p) => board(state, p).board.game.faces)
    expect(faces[0]).toHaveLength(72)
    expect(faces[1]).toEqual(faces[0])
    expect(faces[2]).toEqual(faces[0])
  })

  it('shuffles the same way for racers who make the same moves', () => {
    let state = start(2, 'race')
    state = net.apply(state, 0, { type: 'shuffle' }, rng)!
    state = net.apply(state, 1, { type: 'shuffle' }, rng)!
    expect(board(state, 1).board.game.faces).toEqual(
      board(state, 0).board.game.faces,
    )
    expect(board(state, 0).board.game.shufflesLeft).toBe(2)
  })

  it('takes a free matching pair and counts it as progress', () => {
    let state = start(2, 'race')
    state = net.apply(state, 0, firstPair(state, 0), rng)!
    const [mine, theirs] = net.view(state, 0).standings
    expect(mine.progress).toBeCloseTo(2 / 36)
    expect(theirs.progress).toBe(0)
  })

  it('refuses malformed and illegal actions', () => {
    const state = withGame(
      start(1, 'race'),
      gameOf('teacup', 'random', arrange('teacup', [], 'stuck'), {
        shufflesLeft: 1,
      }),
    )
    const blocked = at(1, 1, 0)
    for (const action of [
      null,
      'pair',
      { type: 'pair' },
      { type: 'pair', a: 0, b: 0 },
      { type: 'pair', a: -1, b: 2 },
      { type: 'pair', a: 0.5, b: 2 },
      { type: 'pair', a: 0, b: 999 },
      { type: 'pair', a: at(0, 2, 0), b: blocked },
      { type: 'undo' },
      { type: 'teleport' },
    ]) {
      expect(net.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('refuses two free tiles that do not match', () => {
    const faces = arrange('teacup', [
      { a: [0, 2, 0], b: [0, 3, 0], fa: 'b5', fb: 'k2' },
    ])
    const state = withGame(start(1, 'race'), gameOf('teacup', 'random', faces))
    expect(
      net.apply(
        state,
        0,
        { type: 'pair', a: at(0, 2, 0), b: at(0, 3, 0) },
        rng,
      ),
    ).toBeNull()
  })

  it('undoes a pair, which puts it back', () => {
    let state = start(1, 'race')
    const before = board(state, 0).board.game.faces
    state = net.apply(state, 0, firstPair(state, 0), rng)!
    state = net.apply(state, 0, { type: 'undo' }, rng)!
    expect(board(state, 0).board.game.faces).toEqual(before)
  })

  it('wins a board by clearing it, and ranks the winner', () => {
    let state = withGame(start(2, 'race'), lastPair())
    state = net.apply(
      state,
      1,
      { type: 'pair', a: at(0, 2, 0), b: at(5, 2, 0) },
      rng,
    )!
    const view = net.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(net.toAct(state)).toEqual([0])
    expect(net.apply(state, 1, { type: 'shuffle' }, rng)).toBeNull()
  })

  it('ends a board with no free pair and no shuffle as lost', () => {
    const stuck = gameOf('teacup', 'random', arrange('teacup', [], 'stuck'), {
      shufflesLeft: 0,
    })
    const state = withGame(start(1, 'race'), stuck)
    expect(net.view(state, 0).standings[0].result).toBe('lost')
    expect(net.toAct(state)).toEqual([])
  })

  it('lets a player give up', () => {
    let state = start(2, 'race')
    state = net.apply(state, 0, { type: 'give-up' }, rng)!
    expect(net.view(state, 0).standings[0].result).toBe('lost')
    expect(net.toAct(state)).toEqual([1])
  })

  it('shares one board in co-op', () => {
    let state = start(2, 'coop')
    state = net.apply(state, 0, firstPair(state, 0), rng)!
    state = net.apply(state, 1, firstPair(state, 1), rng)!
    const views = [board(state, 0), board(state, 1), board(state, null)]
    expect(views[1].board).toEqual(views[0].board)
    expect(views[2].board).toEqual(views[0].board)
    expect(views[0].boardOf).toBeNull()
    expect(views[0].standings.map((s) => s.progress)).toEqual([4 / 36, 4 / 36])
  })

  it('sends views that survive JSON', () => {
    let state = start(2, 'race')
    state = net.apply(state, 0, firstPair(state, 0), rng)!
    state = net.apply(state, 0, { type: 'shuffle' }, rng)!
    const view = net.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
