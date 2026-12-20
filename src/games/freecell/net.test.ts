import { describe, expect, it } from 'vitest'
import { type SoloView } from '../../lib/net/solo'
import { cards } from './fixtures'
import { cardsUp, dealColumns, type Game } from './game'
import { freecell, type Board } from './net'
import { seededRng } from '../shared/random'

type State = ReturnType<typeof freecell.init>

const rng = seededRng(1)

function start(players: number, mode: 'race' | 'coop', cells = '4'): State {
  return freecell.init(players, seededRng(99), { mode, cells })
}

/** Puts a prepared game on every board, for positions a deal won't give. */
function withGame(state: State, game: Game): State {
  const internal = state as unknown as { boards: Board[] }
  return {
    ...state,
    boards: internal.boards.map((b) => ({ ...b, game })),
  } as State
}

const board = (state: State, player: number | null) =>
  freecell.view(state, player) as SoloView<Board>

/** Everything up but the King of spades, which sits alone in column 1. */
const nearlyWon: Game = {
  columns: [cards(['KS']), [], [], [], [], [], [], []],
  cells: [null, null, null, null],
  foundations: [12, 13, 13, 13],
  moves: 0,
}

const up = {
  type: 'move',
  source: { kind: 'column', column: 0, index: 0 },
  target: { kind: 'foundation', suit: 0 },
}

describe('freecell online', () => {
  it('offers the mode and then the number of free cells', () => {
    expect(freecell.options?.map((o) => o.id)).toEqual(['mode', 'cells'])
    expect(freecell.options?.[1].choices.map((c) => c.id)).toEqual([
      '4',
      '3',
      '2',
    ])
  })

  it('deals every racer the same numbered deal', () => {
    const state = start(3, 'race')
    const views = [0, 1, 2].map((p) => board(state, p).board)
    expect(views[1]).toEqual(views[0])
    expect(views[2]).toEqual(views[0])
    // The app's own numbered deal, so it can be replayed alone afterwards:
    // the same columns, less any safe cards that went up at the deal.
    const dealt = dealColumns(views[0].deal)
    views[0].game.columns.forEach((column, c) =>
      expect(dealt[c].slice(0, column.length)).toEqual(column),
    )
    expect(views[0].game.columns.flat().length + cardsUp(views[0].game)).toBe(
      52,
    )
  })

  it('uses the chosen number of free cells', () => {
    expect(board(start(1, 'race', '2'), 0).board.game.cells).toHaveLength(2)
    expect(board(start(1, 'race', 'x'), 0).board.game.cells).toHaveLength(4)
  })

  it('refuses malformed and illegal actions', () => {
    const state = start(1, 'race', '2')
    for (const action of [
      null,
      'move',
      { type: 'undo' },
      { type: 'move' },
      {
        type: 'move',
        source: { kind: 'column', column: 0, index: 6 },
        target: { kind: 'moon' },
      },
      {
        type: 'move',
        source: { kind: 'column', column: 8, index: 0 },
        target: { kind: 'column', column: 0 },
      },
      {
        type: 'move',
        source: { kind: 'column', column: 0, index: -1 },
        target: { kind: 'column', column: 1 },
      },
      // Only two free cells are in play.
      {
        type: 'move',
        source: { kind: 'column', column: 0, index: 6 },
        target: { kind: 'cell', cell: 3 },
      },
      // Legal shape, but the free cell is empty.
      {
        type: 'move',
        source: { kind: 'cell', cell: 0 },
        target: { kind: 'column', column: 0 },
      },
    ]) {
      expect(freecell.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('accepts a legal move and counts it', () => {
    const state = start(1, 'race')
    const column = board(state, 0).board.game.columns[0]
    const next = freecell.apply(
      state,
      0,
      {
        type: 'move',
        source: { kind: 'column', column: 0, index: column.length - 1 },
        target: { kind: 'cell', cell: 0 },
      },
      rng,
    )!
    expect(next).not.toBeNull()
    expect(board(next, 0).board.game.moves).toBe(1)
    expect(board(next, 0).board.game.cells[0]).toEqual(column.at(-1))
  })

  it('sends safe cards up on its own after a move', () => {
    const state = withGame(start(1, 'race'), {
      columns: [cards(['AH', 'AS']), [], [], [], [], [], [], []],
      cells: [null, null, null, null],
      foundations: [0, 0, 0, 0],
      moves: 0,
    })
    const next = freecell.apply(
      state,
      0,
      {
        type: 'move',
        source: { kind: 'column', column: 0, index: 1 },
        target: { kind: 'cell', cell: 0 },
      },
      rng,
    )!
    // Both aces are safe, so both go up.
    expect(board(next, 0).board.game.foundations).toEqual([1, 1, 0, 0])
  })

  it('counts progress as cards on the foundations', () => {
    const state = withGame(start(1, 'race'), nearlyWon)
    expect(board(state, 0).standings[0].progress).toBeCloseTo(51 / 52)
  })

  it('wins when the last card goes up, and then takes no more moves', () => {
    let state = withGame(start(2, 'race'), nearlyWon)
    state = freecell.apply(state, 1, up, rng)!
    const view = board(state, 1)
    expect(view.standings[1]).toMatchObject({ result: 'won', place: 1 })
    expect(view.standings[0].result).toBeNull()
    expect(freecell.toAct(state)).toEqual([0])
    expect(freecell.apply(state, 1, { type: 'give-up' }, rng)).toBeNull()
  })

  it('lets a stuck player give up', () => {
    let state = start(2, 'race')
    state = freecell.apply(state, 0, { type: 'give-up' }, rng)!
    expect(board(state, 0).standings[0].result).toBe('lost')
    expect(freecell.toAct(state)).toEqual([1])
  })

  it('shares one board in co-op', () => {
    let state = withGame(start(2, 'coop'), nearlyWon)
    expect(freecell.toAct(state)).toEqual([0, 1])
    state = freecell.apply(state, 1, up, rng)!
    expect(board(state, 0).board).toEqual(board(state, 1).board)
    expect(board(state, 0).boardOf).toBeNull()
    expect(board(state, 0).over).toBe(true)
    expect(board(state, 0).standings.map((s) => s.result)).toEqual([
      'won',
      'won',
    ])
  })

  it('sends a view that survives the wire', () => {
    const state = start(2, 'race')
    for (const player of [0, 1, null]) {
      // Every FreeCell card is dealt face up, so there is nothing to hide.
      expect(JSON.parse(JSON.stringify(board(state, player)))).toEqual(
        board(state, player),
      )
    }
  })
})
