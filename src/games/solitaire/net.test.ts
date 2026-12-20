import { describe, expect, it } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { cardFromCode, type Card } from './cards'
import { gameOf, type Game } from './game'
import { solitaire, type Board } from './net'
import { seededRng } from '../shared/random'

type State = ReturnType<typeof solitaire.init>

const rng = seededRng(1)

function start(players: number, mode: 'race' | 'coop', draw = '1'): State {
  return solitaire.init(players, seededRng(99), { mode, draw })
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
  solitaire.view(state, player) as SoloView<Board>

const cardsIn = (game: Game): Card[] => [
  ...game.stock,
  ...game.waste,
  ...game.foundations.flat(),
  ...game.tableau.flat(),
]

/** One card short of a win: the King of spades waits on the waste. */
const nearlyWon = gameOf({
  waste: [cardFromCode('KS')],
  foundations: { 0: 12, 1: 13, 2: 13, 3: 13 },
})

describe('solitaire online', () => {
  it('offers the mode and then the draw', () => {
    expect(solitaire.options?.map((o) => o.id)).toEqual(['mode', 'draw'])
  })

  it('deals every racer the same table', () => {
    const state = start(3, 'race')
    const tops = [0, 1, 2].map((p) =>
      board(state, p).board.game.tableau.map((column) => column.at(-1)),
    )
    expect(tops[1]).toEqual(tops[0])
    expect(tops[2]).toEqual(tops[0])
  })

  it('draws the same cards for racers who make the same moves', () => {
    let state = start(2, 'race', '3')
    state = solitaire.apply(state, 0, { type: 'stock' }, rng)!
    state = solitaire.apply(state, 1, { type: 'stock' }, rng)!
    const waste0 = board(state, 0).board.game.waste
    expect(waste0).toHaveLength(3)
    expect(board(state, 1).board.game.waste).toEqual(waste0)
  })

  it('refuses malformed and illegal actions', () => {
    const state = start(1, 'race')
    for (const action of [
      null,
      'stock',
      { type: 'undo' },
      { type: 'move' },
      { type: 'move', source: { kind: 'waste' }, target: { kind: 'moon' } },
      {
        type: 'move',
        source: { kind: 'tableau', column: 9, index: 0 },
        target: { kind: 'tableau', column: 0 },
      },
      {
        type: 'move',
        source: { kind: 'tableau', column: 0, index: -1 },
        target: { kind: 'tableau', column: 1 },
      },
      // Legal shape, but the waste is empty.
      {
        type: 'move',
        source: { kind: 'waste' },
        target: { kind: 'foundation', suit: 0 },
      },
    ]) {
      expect(solitaire.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('accepts a legal move between columns', () => {
    const state = withGame(
      start(1, 'race'),
      gameOf({
        tableau: [
          [cardFromCode('-KH'), cardFromCode('QS')],
          [cardFromCode('JD')],
        ],
      }),
    )
    // The jack goes on the queen, which sits on a face-down king.
    expect(
      solitaire.apply(
        state,
        0,
        {
          type: 'move',
          source: { kind: 'tableau', column: 1, index: 0 },
          target: { kind: 'tableau', column: 0 },
        },
        rng,
      ),
    ).not.toBeNull()
  })

  it('counts progress as cards on the foundations', () => {
    const state = withGame(start(1, 'race'), nearlyWon)
    expect(board(state, 0).standings[0].progress).toBeCloseTo(51 / 52)
  })

  it('wins when the last card goes up, and then takes no more moves', () => {
    let state = withGame(start(2, 'race'), nearlyWon)
    const up = {
      type: 'move',
      source: { kind: 'waste' },
      target: { kind: 'foundation', suit: 0 },
    }
    state = solitaire.apply(state, 1, up, rng)!
    const view = board(state, 1)
    expect(view.standings[1]).toMatchObject({ result: 'won', place: 1 })
    expect(view.standings[0].result).toBeNull()
    expect(solitaire.toAct(state)).toEqual([0])
    expect(solitaire.apply(state, 1, { type: 'stock' }, rng)).toBeNull()
  })

  it('finishes by itself once every card is face up', () => {
    let state = withGame(
      start(1, 'race'),
      gameOf({
        waste: [cardFromCode('QS')],
        tableau: [[cardFromCode('KS')]],
        foundations: { 0: 11, 1: 13, 2: 13, 3: 13 },
      }),
    )
    state = solitaire.apply(
      state,
      0,
      {
        type: 'move',
        source: { kind: 'waste' },
        target: { kind: 'foundation', suit: 0 },
      },
      rng,
    )!
    expect(board(state, 0).standings[0].result).toBe('won')
  })

  it('lets a stuck player give up', () => {
    let state = start(2, 'race')
    state = solitaire.apply(state, 0, { type: 'give-up' }, rng)!
    expect(board(state, 0).standings[0].result).toBe('lost')
    expect(solitaire.toAct(state)).toEqual([1])
  })

  it('shares one board in co-op', () => {
    let state = start(2, 'coop')
    state = solitaire.apply(state, 0, { type: 'stock' }, rng)!
    state = solitaire.apply(state, 1, { type: 'stock' }, rng)!
    expect(board(state, 0).board.game.moves).toBe(2)
    expect(board(state, 1).board).toEqual(board(state, 0).board)
    expect(board(state, 0).boardOf).toBeNull()
  })

  it('never sends a face-down card’s face', () => {
    let state = start(2, 'race')
    state = solitaire.apply(state, 0, { type: 'stock' }, rng)!
    for (const player of [0, 1, null]) {
      const game = board(state, player).board.game
      const hidden = cardsIn(game).filter((card) => !card.faceUp)
      // 21 face-down cards under the columns' tops, and the stock.
      expect(hidden.length).toBeGreaterThan(21)
      for (const card of hidden)
        expect(card).toEqual({ rank: 0, suit: 0, faceUp: false })
      expect(JSON.parse(JSON.stringify(board(state, player)))).toEqual(
        board(state, player),
      )
    }
  })
})
