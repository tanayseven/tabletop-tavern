import { describe, expect, it } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import type { Game } from './game'
import { fullRun, layout } from './fixtures'
import { spider, type Board } from './net'
import { seededRng } from '../shared/random'

type State = ReturnType<typeof spider.init>

const rng = seededRng(1)

function start(players: number, mode: 'race' | 'coop', suits = '1'): State {
  return spider.init(players, seededRng(99), { mode, suits })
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
  spider.view(state, player) as SoloView<Board>

/** Seven runs gone; the eighth waits for its Ace from column two. */
const nearlyWon = layout({
  cols: [fullRun('S').slice(0, 12), ['AS']],
  completed: [0, 0, 0, 0, 0, 0, 0],
})
const finishing = { type: 'move', from: 1, index: 0, to: 0 }

describe('spider online', () => {
  it('offers the mode and then the suits', () => {
    expect(spider.options?.map((o) => o.id)).toEqual(['mode', 'suits'])
    expect(spider.options?.[1].choices.map((c) => c.id)).toEqual([
      '1',
      '2',
      '4',
    ])
  })

  it('deals with the suits chosen', () => {
    expect(board(start(1, 'race', '4'), 0).board.game.suits).toBe(4)
    expect(board(start(1, 'race', 'nine'), 0).board.game.suits).toBe(1)
  })

  it('deals every racer the same table, and the same rows from the stock', () => {
    let state = start(3, 'race', '2')
    const first = board(state, 0).board.game.tableau
    expect(board(state, 1).board.game.tableau).toEqual(first)
    expect(board(state, 2).board.game.tableau).toEqual(first)
    state = spider.apply(state, 0, { type: 'deal' }, rng)!
    state = spider.apply(state, 2, { type: 'deal' }, rng)!
    expect(board(state, 2).board.game.tableau).toEqual(
      board(state, 0).board.game.tableau,
    )
  })

  it('refuses malformed and illegal actions', () => {
    const state = start(1, 'race')
    for (const action of [
      null,
      'deal',
      { type: 'undo' },
      { type: 'move' },
      { type: 'move', from: 0, index: 0, to: 10 },
      { type: 'move', from: -1, index: 0, to: 1 },
      { type: 'move', from: '0', index: 5, to: 1 },
      { type: 'move', from: 0, index: 1.5, to: 1 },
      // Legal shape, but the card is face down.
      { type: 'move', from: 0, index: 0, to: 1 },
      // Legal shape, but the same column.
      { type: 'move', from: 0, index: 5, to: 0 },
    ]) {
      expect(spider.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('accepts a legal move between columns', () => {
    const state = withGame(
      start(1, 'race'),
      layout({ cols: [['-KH', '9S'], ['8S']] }),
    )
    const next = spider.apply(
      state,
      0,
      { type: 'move', from: 1, index: 0, to: 0 },
      rng,
    )!
    expect(board(next, 0).board.game.tableau[0]).toHaveLength(3)
  })

  it('measures progress by runs completed and cards brought into view', () => {
    const fresh = start(1, 'race')
    expect(board(fresh, 0).standings[0].progress).toBe(0)
    const almost = withGame(fresh, nearlyWon)
    expect(board(almost, 0).standings[0].progress).toBeCloseTo((7 / 8 + 1) / 2)
  })

  it('wins when the last run completes, and then takes no more moves', () => {
    let state = withGame(start(2, 'race'), nearlyWon)
    state = spider.apply(state, 1, finishing, rng)!
    const view = board(state, 1)
    expect(view.standings[1]).toMatchObject({
      result: 'won',
      place: 1,
      progress: 1,
    })
    expect(view.standings[0].result).toBeNull()
    expect(spider.toAct(state)).toEqual([0])
    expect(spider.apply(state, 1, { type: 'give-up' }, rng)).toBeNull()
  })

  it('lets a stuck player give up', () => {
    let state = start(2, 'race')
    state = spider.apply(state, 0, { type: 'give-up' }, rng)!
    expect(board(state, 0).standings[0].result).toBe('lost')
    expect(spider.toAct(state)).toEqual([1])
  })

  it('shares one board in co-op', () => {
    let state = start(2, 'coop')
    state = spider.apply(state, 0, { type: 'deal' }, rng)!
    state = spider.apply(state, 1, { type: 'deal' }, rng)!
    expect(board(state, 0).board.game.moves).toBe(2)
    expect(board(state, 1).board).toEqual(board(state, 0).board)
    expect(board(state, 0).boardOf).toBeNull()
    state = withGame(state, nearlyWon)
    state = spider.apply(state, 1, finishing, rng)!
    expect(board(state, 0).standings.map((s) => s.result)).toEqual([
      'won',
      'won',
    ])
    expect(board(state, 0).over).toBe(true)
  })

  it('never sends a face-down card’s face or identity', () => {
    let state = start(2, 'race', '4')
    state = spider.apply(state, 0, { type: 'deal' }, rng)!
    for (const player of [0, 1, null]) {
      const view = board(state, player)
      const game = view.board.game
      const hidden = [...game.stock, ...game.tableau.flat()].filter(
        (card) => !card.faceUp,
      )
      expect(hidden.length).toBeGreaterThanOrEqual(44 + 40)
      for (const card of hidden) {
        expect(card).toMatchObject({ rank: 0, suit: 0, faceUp: false })
        expect(card.id).toBeLessThan(0)
      }
      const ids = [...game.stock, ...game.tableau.flat()].map((c) => c.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })
})
