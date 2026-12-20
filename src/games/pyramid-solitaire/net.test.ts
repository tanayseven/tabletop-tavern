import { describe, expect, it } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { cardFromCode, type Card } from './cards'
import { dealFrom, PYRAMID_SIZE, type Game } from './game'
import { fixedPack } from './fixtures'
import {
  HIDDEN,
  pick,
  pyramidSolitaire,
  type Board,
  type BoardView,
} from './net'
import { seededRng } from '../shared/random'

type State = ReturnType<typeof pyramidSolitaire.init>

const rng = seededRng(1)
const game = pyramidSolitaire

function start(players: number, mode: 'race' | 'coop', passes = 'standard') {
  return game.init(players, seededRng(99), { mode, passes })
}

/** Puts a prepared game on every board, for positions a deal won't give. */
function withGame(state: State, prepared: Game): State {
  const internal = state as unknown as { boards: Board[] }
  return {
    ...state,
    boards: internal.boards.map(() => ({ game: prepared, gaveUp: false })),
  } as State
}

const board = (state: State, player: number | null) =>
  game.view(state, player) as SoloView<BoardView>

/** Only the King of clubs is left, at the bottom right. */
function nearlyWon(): Game {
  const dealt = dealFrom(fixedPack({ 27: 'KC' }), 'standard')
  return {
    ...dealt,
    pyramid: dealt.pyramid.map((card, i) => (i === 27 ? card : null)),
  }
}

/** The 5♠ and 8♠ together at the bottom left, with nothing else to remove. */
function pairAtBottom(): Game {
  return dealFrom(fixedPack({ 21: '5S', 22: '8S' }), 'standard')
}

describe('pyramid solitaire online', () => {
  it('offers the mode and then the passes, Standard first', () => {
    expect(game.options?.map((o) => o.id)).toEqual(['mode', 'passes'])
    expect(game.options?.[1].choices.map((c) => c.id)).toEqual([
      'standard',
      'relaxed',
      'strict',
    ])
  })

  it('deals every racer the same pyramid and stock', () => {
    const state = start(3, 'race', 'strict')
    const internal = state as unknown as { boards: Board[] }
    expect(internal.boards[1]).toEqual(internal.boards[0])
    expect(internal.boards[2]).toEqual(internal.boards[0])
    expect(internal.boards[0].game.passes).toBe('strict')
    expect(board(state, 2).board.game.pyramid).toEqual(
      board(state, 0).board.game.pyramid,
    )
  })

  it('turns up the same card for racers who turn the stock', () => {
    let state = start(2, 'race')
    state = game.apply(state, 0, { type: 'stock' }, rng)!
    state = game.apply(state, 1, { type: 'stock' }, rng)!
    const waste = board(state, 0).board.game.waste
    expect(waste).toHaveLength(1)
    expect(board(state, 1).board.game.waste).toEqual(waste)
  })

  it('refuses malformed and illegal actions', () => {
    const state = withGame(start(1, 'race'), pairAtBottom())
    for (const action of [
      null,
      'stock',
      { type: 'undo' },
      { type: 'remove' },
      { type: 'remove', refs: [] },
      { type: 'remove', refs: [21, 22, 23] },
      { type: 'remove', refs: [28] },
      { type: 'remove', refs: [-1, 22] },
      { type: 'remove', refs: ['stock'] },
      // Legal shape, but they don't make 13, or are covered.
      { type: 'remove', refs: [21, 23] },
      { type: 'remove', refs: [0, 22] },
      // The waste is empty.
      { type: 'remove', refs: ['waste', 22] },
    ]) {
      expect(game.apply(state, 0, action, rng)).toBeNull()
    }
    expect(
      game.apply(state, 0, { type: 'remove', refs: [21, 22] }, rng),
    ).not.toBeNull()
  })

  it('counts progress as pyramid cards removed', () => {
    let state = withGame(start(1, 'race'), pairAtBottom())
    expect(board(state, 0).standings[0].progress).toBe(0)
    state = game.apply(state, 0, { type: 'remove', refs: [22, 21] }, rng)!
    expect(board(state, 0).standings[0].progress).toBeCloseTo(2 / PYRAMID_SIZE)
  })

  it('wins when the pyramid is cleared, and then takes no more moves', () => {
    let state = withGame(start(2, 'race'), nearlyWon())
    state = game.apply(state, 1, { type: 'remove', refs: [27] }, rng)!
    const view = board(state, 1)
    expect(view.board.result).toBe('won')
    expect(view.standings[1]).toMatchObject({ result: 'won', place: 1 })
    expect(view.standings[0].result).toBeNull()
    expect(game.toAct(state)).toEqual([0])
    expect(game.apply(state, 1, { type: 'stock' }, rng)).toBeNull()
  })

  it('is lost when the rules say nothing can ever be removed', () => {
    const dealt = nearlyWon()
    // A lone Queen with nothing to come cannot be removed.
    const stuck: Game = {
      ...dealt,
      pyramid: dealt.pyramid.map((card, i) =>
        i === 27 ? cardFromCode('QC') : card,
      ),
      stock: [],
      waste: [],
    }
    const state = withGame(start(1, 'race'), stuck)
    expect(board(state, 0).board.result).toBe('lost')
    expect(game.toAct(state)).toEqual([])
  })

  it('lets a player give up', () => {
    let state = start(2, 'race', 'relaxed')
    state = game.apply(state, 0, { type: 'give-up' }, rng)!
    expect(board(state, 0).standings[0].result).toBe('lost')
    expect(board(state, 0).board.gaveUp).toBe(true)
    expect(game.toAct(state)).toEqual([1])
  })

  it('shares one board in co-op', () => {
    let state = withGame(start(2, 'coop'), pairAtBottom())
    state = game.apply(state, 0, { type: 'stock' }, rng)!
    state = game.apply(state, 1, { type: 'remove', refs: [21, 22] }, rng)!
    expect(board(state, 0).board.game.waste).toHaveLength(1)
    expect(board(state, 0).board.game.pyramid[21]).toBeNull()
    expect(board(state, 1).board).toEqual(board(state, 0).board)
    expect(board(state, 0).boardOf).toBeNull()
  })

  it('never sends the stock’s faces or the deal number', () => {
    let state = start(2, 'race')
    state = game.apply(state, 0, { type: 'stock' }, rng)!
    for (const player of [0, 1, null]) {
      const view = board(state, player)
      const { stock, dealNumber } = view.board.game
      expect(stock.length).toBeGreaterThan(20)
      for (const card of stock) expect(card).toEqual(HIDDEN)
      expect(dealNumber).toBeNull()
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })
})

describe('pick', () => {
  const g = pairAtBottom()
  const at = (code: string): Card => cardFromCode(code)

  it('selects, then sends a pair that makes 13', () => {
    const first = pick(g, null, 21)
    expect(first).toMatchObject({ selected: 21 })
    expect(first.remove).toBeUndefined()
    expect(pick(g, 21, 22)).toMatchObject({ selected: null, remove: [21, 22] })
  })

  it('sends a King on its own', () => {
    expect(pick(nearlyWon(), null, 27).remove).toEqual([27])
  })

  it('refuses a covered card and keeps the selection', () => {
    const result = pick(g, 21, 0)
    expect(result.selected).toBe(21)
    expect(result.message).toMatch(/covered/)
    expect(at('5S').rank + at('8S').rank).toBe(13)
  })

  it('reselects when the pair does not make 13', () => {
    expect(pick(g, 21, 23)).toMatchObject({ selected: 23 })
  })
})
