import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import { nonograms, type Board, type BoardView } from './net'

/**
 * The online rules over the real puzzle generator. The host's state is
 * opaque to players, so these tests reach into it only to find the picture
 * a player would be racing towards.
 */

const rng = seededRng(1)

type State = ReturnType<typeof nonograms.init>

const boards = (state: State) =>
  (state as unknown as { boards: Board[] }).boards

const boardOf = (state: State, player: number | null) =>
  nonograms.view(state, player).board as BoardView

const progressOf = (state: State, player: number) =>
  nonograms.view(state, player).standings[player].progress

const shade = (cell: number) => ({ type: 'mark', cell, action: 'shade' })

/** Shades the picture's cells on `player`'s board, leaving `stopShort` out. */
function solve(state: State, player: number, stopShort = 0): State {
  const board = boards(state)[nonograms.view(state, player).boardOf ?? 0]
  const cells = board.puzzle.solution
    .map((shaded, i) => (shaded ? i : -1))
    .filter((i) => i >= 0)
  for (const cell of cells.slice(0, cells.length - stopShort)) {
    state = nonograms.apply(state, player, shade(cell), rng)!
  }
  return state
}

describe('Nonograms online', () => {
  it('offers race or co-op, then a difficulty', () => {
    expect(nonograms.options?.map((o) => o.id)).toEqual(['mode', 'difficulty'])
    expect(nonograms.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('gives every racer the same puzzle at the chosen size', () => {
    const state = nonograms.init(3, seededRng(9), {
      mode: 'race',
      difficulty: 'medium',
    })
    const clues = [0, 1, 2].map((p) =>
      JSON.stringify([boardOf(state, p).rows, boardOf(state, p).columns]),
    )
    expect(new Set(clues).size).toBe(1)
    expect(boardOf(state, 0).size).toBe(8)
    expect(boardOf(state, 0).marks).toHaveLength(64)
  })

  it('never shows anyone the picture', () => {
    const state = nonograms.init(2, seededRng(3), { mode: 'race' })
    for (const player of [0, 1, null]) {
      const view = nonograms.view(state, player)
      expect(Object.keys(view.board).sort()).toEqual([
        'columns',
        'marks',
        'rows',
        'size',
      ])
      expect(JSON.stringify(view)).not.toContain('solution')
      // Views cross the network as JSON.
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })

  it('refuses malformed and pointless marks', () => {
    const state = nonograms.init(1, seededRng(4), { mode: 'race' })
    for (const action of [
      null,
      'shade',
      { type: 'mark' },
      { type: 'mark', cell: 0 },
      { type: 'mark', cell: 0, action: 'fill' },
      { type: 'mark', cell: 25, action: 'shade' },
      { type: 'mark', cell: -1, action: 'shade' },
      { type: 'mark', cell: 1.5, action: 'shade' },
      { type: 'mark', cell: '3', action: 'shade' },
      { type: 'paint', cell: 0, action: 'shade' },
      // Nothing to clear.
      { type: 'mark', cell: 0, action: 'clear' },
    ]) {
      expect(nonograms.apply(state, 0, action, rng)).toBeNull()
    }
    const crossed = nonograms.apply(
      state,
      0,
      { type: 'mark', cell: 3, action: 'cross' },
      rng,
    )!
    expect(boardOf(crossed, 0).marks[3]).toBe('crossed')
    const cleared = nonograms.apply(
      crossed,
      0,
      { type: 'mark', cell: 3, action: 'clear' },
      rng,
    )!
    expect(boardOf(cleared, 0).marks[3]).toBe('blank')
  })

  it('measures progress by right shading, with wrong shades counting against', () => {
    let state = nonograms.init(1, seededRng(5), { mode: 'race' })
    const { solution } = boards(state)[0].puzzle
    const empty = solution.findIndex((shaded) => !shaded)
    const right = solution.findIndex((shaded) => shaded)
    const target = solution.filter(Boolean).length

    state = nonograms.apply(state, 0, shade(empty), rng)!
    expect(progressOf(state, 0)).toBe(0)
    state = nonograms.apply(state, 0, shade(right), rng)!
    expect(progressOf(state, 0)).toBe(0)

    // Crosses are notes, and count for nothing either way.
    state = nonograms.apply(
      state,
      0,
      { type: 'mark', cell: empty, action: 'cross' },
      rng,
    )!
    expect(progressOf(state, 0)).toBeCloseTo(1 / target)

    // Shading every cell scores nothing.
    let all = nonograms.init(1, seededRng(5), { mode: 'race' })
    for (let cell = 0; cell < solution.length; cell++) {
      all = nonograms.apply(all, 0, shade(cell), rng)!
    }
    expect(progressOf(all, 0)).toBeLessThan(0.5)

    state = solve(nonograms.init(1, seededRng(5), { mode: 'race' }), 0, 1)
    expect(progressOf(state, 0)).toBeCloseTo((target - 1) / target)
  })

  it('ranks the racer who solves first, and locks a solved board', () => {
    let state = nonograms.init(2, seededRng(6), { mode: 'race' })
    state = solve(state, 1)
    const view = nonograms.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(view.standings[0].result).toBeNull()
    expect(nonograms.toAct(state)).toEqual([0])
    expect(
      nonograms.apply(
        state,
        1,
        { type: 'mark', cell: 0, action: 'cross' },
        rng,
      ),
    ).toBeNull()
    state = solve(state, 0)
    expect(nonograms.view(state, 0).over).toBe(true)
    expect(nonograms.view(state, 0).standings[0].place).toBe(2)
  })

  it('shares one grid in co-op', () => {
    let state = nonograms.init(2, seededRng(7), { mode: 'coop' })
    state = nonograms.apply(
      state,
      1,
      { type: 'mark', cell: 0, action: 'cross' },
      rng,
    )!
    expect(boardOf(state, 0).marks[0]).toBe('crossed')
    expect(nonograms.view(state, 0).boardOf).toBeNull()
    // Two players finish it between them.
    const cells = boards(state)[0]
      .puzzle.solution.map((shaded, i) => (shaded ? i : -1))
      .filter((i) => i >= 0)
    cells.forEach((cell, k) => {
      state = nonograms.apply(state, k % 2, shade(cell), rng)!
    })
    const view = nonograms.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'won')).toBe(true)
    expect(nonograms.toAct(state)).toEqual([])
  })
})
