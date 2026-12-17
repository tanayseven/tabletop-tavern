import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { miniSudoku, type Board, type MiniView } from './net'
import { SHAPE } from './grid'

/**
 * The online rules over the real puzzle generator. The host's state is
 * opaque to players, so these tests reach into it only to find the solution
 * a player would be racing towards.
 */

const rng = seededRng(1)

type State = ReturnType<typeof miniSudoku.init>

const boards = (state: State) =>
  (state as unknown as { boards: Board[] }).boards

function solve(state: State, player: number, stopShort = 0): State {
  const board = boards(state)[miniSudoku.view(state, player).boardOf ?? 0]
  const empty = board.game.givens
    .map((g, i) => (g === null ? i : -1))
    .filter((i) => i >= 0)
  for (const cell of empty.slice(0, empty.length - stopShort)) {
    const digit = board.solution[cell]
    state = miniSudoku.apply(
      state,
      player,
      { type: 'enter', cell, digit },
      rng,
    )!
  }
  return state
}

const boardOf = (state: State, player: number | null) =>
  miniSudoku.view(state, player).board as MiniView

describe('Mini Sudoku online', () => {
  it('offers race or co-op, then a difficulty', () => {
    expect(miniSudoku.options?.map((o) => o.id)).toEqual(['mode', 'difficulty'])
    expect(miniSudoku.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('gives every racer the same puzzle', () => {
    const state = miniSudoku.init(3, seededRng(9), {
      mode: 'race',
      difficulty: 'medium',
    })
    const givens = [0, 1, 2].map((p) => boardOf(state, p).givens.join())
    expect(new Set(givens).size).toBe(1)
    // Medium gives away fewer cells than the full grid.
    expect(
      boardOf(state, 0).givens.filter((g) => g !== null).length,
    ).toBeLessThan(SHAPE.cellCount)
  })

  it('never shows anyone the solution', () => {
    const state = miniSudoku.init(2, seededRng(3), { mode: 'race' })
    for (const player of [0, 1, null]) {
      const view = miniSudoku.view(state, player)
      expect(Object.keys(view.board as object).sort()).toEqual([
        'cells',
        'givens',
      ])
      expect(JSON.stringify(view)).not.toContain('solution')
      // Views cross the network as JSON.
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })

  it('refuses malformed and illegal moves', () => {
    const state = miniSudoku.init(1, seededRng(4), { mode: 'race' })
    const given = boardOf(state, 0).givens.findIndex((g) => g !== null)
    const empty = boardOf(state, 0).givens.findIndex((g) => g === null)
    for (const action of [
      null,
      'enter',
      { type: 'enter', cell: empty, digit: 0 },
      // A 6x6 grid has no 7.
      { type: 'enter', cell: empty, digit: 7 },
      { type: 'enter', cell: empty, digit: 1.5 },
      { type: 'enter', cell: SHAPE.cellCount, digit: 1 },
      { type: 'enter', cell: -1, digit: 1 },
      { type: 'enter', cell: '3', digit: 1 },
      { type: 'enter', cell: given, digit: 1 },
      // Nothing to erase.
      { type: 'erase', cell: empty },
      { type: 'erase', cell: given },
      { type: 'nuke' },
    ]) {
      expect(miniSudoku.apply(state, 0, action, rng)).toBeNull()
    }
    const entered = miniSudoku.apply(
      state,
      0,
      { type: 'enter', cell: empty, digit: 1 },
      rng,
    )!
    expect(boardOf(entered, 0).cells[empty]).toBe(1)
    // The same digit again changes nothing.
    expect(
      miniSudoku.apply(
        entered,
        0,
        { type: 'enter', cell: empty, digit: 1 },
        rng,
      ),
    ).toBeNull()
    const erased = miniSudoku.apply(
      entered,
      0,
      { type: 'erase', cell: empty },
      rng,
    )
    expect(boardOf(erased!, 0).cells[empty]).toBeNull()
  })

  it('measures progress by right digits, not filled cells', () => {
    let state = miniSudoku.init(1, seededRng(5), { mode: 'race' })
    const board = boards(state)[0]
    const empty = board.game.givens.findIndex((g) => g === null)
    const wrong = (board.solution[empty] % SHAPE.size) + 1
    state = miniSudoku.apply(
      state,
      0,
      { type: 'enter', cell: empty, digit: wrong },
      rng,
    )!
    expect(miniSudoku.view(state, 0).standings[0].progress).toBe(0)
    state = solve(state, 0, 1)
    const progress = miniSudoku.view(state, 0).standings[0].progress
    expect(progress).toBeGreaterThan(0.85)
    expect(progress).toBeLessThan(1)
  })

  it('ranks the racer who solves first, and locks a solved board', () => {
    let state = miniSudoku.init(2, seededRng(6), { mode: 'race' })
    state = solve(state, 1)
    const view = miniSudoku.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(view.standings[0].result).toBeNull()
    expect(miniSudoku.toAct(state)).toEqual([0])
    const empty = boardOf(state, 0).givens.findIndex((g) => g === null)
    expect(
      miniSudoku.apply(state, 1, { type: 'erase', cell: empty }, rng),
    ).toBeNull()
    state = solve(state, 0)
    expect(miniSudoku.view(state, 0).over).toBe(true)
    expect(miniSudoku.view(state, 0).standings[0].place).toBe(2)
  })

  it('shares one grid in co-op', () => {
    let state = miniSudoku.init(2, seededRng(7), { mode: 'coop' })
    const empty = boardOf(state, 0).givens.findIndex((g) => g === null)
    state = miniSudoku.apply(
      state,
      1,
      { type: 'enter', cell: empty, digit: 5 },
      rng,
    )!
    expect(boardOf(state, 0).cells[empty]).toBe(5)
    expect(miniSudoku.view(state, 0).boardOf).toBeNull()
    state = solve(state, 0)
    const view = miniSudoku.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'won')).toBe(true)
    expect(miniSudoku.toAct(state)).toEqual([])
  })
})
