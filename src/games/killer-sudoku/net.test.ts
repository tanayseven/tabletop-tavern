import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import type { Game } from './game'
import { CELLS, type Digit } from './grid'
import { killerSudoku, type Board } from './net'

/**
 * The online rules over the real puzzle generator. The host's state is
 * opaque to players, so these tests reach into it only to find the solution
 * a player would be racing towards.
 */

const rng = seededRng(1)

type State = ReturnType<typeof killerSudoku.init>

const boards = (state: State) =>
  (state as unknown as { boards: Board[] }).boards

function solve(state: State, player: number, stopShort = 0): State {
  const board = boards(state)[killerSudoku.view(state, player).boardOf ?? 0]
  for (let cell = 0; cell < CELLS - stopShort; cell++) {
    if (board.game.entries[cell] === board.solution[cell]) continue
    const digit = board.solution[cell] as Digit
    const next = killerSudoku.apply(
      state,
      player,
      { type: 'enter', cell, digit },
      rng,
    )
    // Someone else may already have entered it in co-op.
    if (next) state = next
  }
  return state
}

const boardOf = (state: State, player: number | null) =>
  killerSudoku.view(state, player).board as Game

describe('Killer Sudoku online', () => {
  it('offers race or co-op, then a difficulty', () => {
    expect(killerSudoku.options?.map((o) => o.id)).toEqual([
      'mode',
      'difficulty',
    ])
    expect(killerSudoku.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('gives every racer the same puzzle at the chosen difficulty', () => {
    const state = killerSudoku.init(3, seededRng(9), {
      mode: 'race',
      difficulty: 'medium',
    })
    const cages = [0, 1, 2].map((p) => JSON.stringify(boardOf(state, p).cages))
    expect(new Set(cages).size).toBe(1)
    expect(boardOf(state, 0).difficulty).toBe('medium')
    expect(boardOf(state, 0).entries.every((v) => v === null)).toBe(true)
  })

  it('never shows anyone the solution', () => {
    const state = killerSudoku.init(2, seededRng(3), { mode: 'race' })
    for (const player of [0, 1, null]) {
      const view = killerSudoku.view(state, player)
      expect(Object.keys(view.board as object).sort()).toEqual([
        'cageOf',
        'cages',
        'difficulty',
        'entries',
      ])
      expect(JSON.stringify(view)).not.toContain('solution')
      // Views cross the network as JSON.
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })

  it('refuses malformed and no-op moves', () => {
    const state = killerSudoku.init(1, seededRng(4), { mode: 'race' })
    for (const action of [
      null,
      'enter',
      { type: 'enter', cell: 0, digit: 0 },
      { type: 'enter', cell: 0, digit: 10 },
      { type: 'enter', cell: 0, digit: 1.5 },
      { type: 'enter', cell: CELLS, digit: 1 },
      { type: 'enter', cell: -1, digit: 1 },
      { type: 'enter', cell: '3', digit: 1 },
      { type: 'enter', cell: 0 },
      // Nothing to erase.
      { type: 'erase', cell: 0 },
      { type: 'erase', cell: 2.5 },
      { type: 'nuke' },
    ]) {
      expect(killerSudoku.apply(state, 0, action, rng)).toBeNull()
    }
    const entered = killerSudoku.apply(
      state,
      0,
      { type: 'enter', cell: 0, digit: 1 },
      rng,
    )!
    expect(boardOf(entered, 0).entries[0]).toBe(1)
    // The same digit again changes nothing.
    expect(
      killerSudoku.apply(entered, 0, { type: 'enter', cell: 0, digit: 1 }, rng),
    ).toBeNull()
    const erased = killerSudoku.apply(
      entered,
      0,
      { type: 'erase', cell: 0 },
      rng,
    )
    expect(boardOf(erased!, 0).entries[0]).toBeNull()
  })

  it('measures progress by right digits, not filled cells', () => {
    let state = killerSudoku.init(1, seededRng(5), { mode: 'race' })
    const { solution } = boards(state)[0]
    const wrong = (((solution[0] as number) % 9) + 1) as Digit
    state = killerSudoku.apply(
      state,
      0,
      { type: 'enter', cell: 0, digit: wrong },
      rng,
    )!
    expect(killerSudoku.view(state, 0).standings[0].progress).toBe(0)
    state = solve(state, 0, 1)
    const progress = killerSudoku.view(state, 0).standings[0].progress
    expect(progress).toBeCloseTo(80 / 81)
  })

  it('ranks the racer who solves first, and locks a solved board', () => {
    let state = killerSudoku.init(2, seededRng(6), { mode: 'race' })
    state = solve(state, 1)
    const view = killerSudoku.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(view.standings[0].result).toBeNull()
    expect(killerSudoku.toAct(state)).toEqual([0])
    expect(
      killerSudoku.apply(state, 1, { type: 'erase', cell: 0 }, rng),
    ).toBeNull()
    // Player 0's board is untouched by player 1's race.
    expect(boardOf(state, 0).entries.every((v) => v === null)).toBe(true)
    state = solve(state, 0)
    expect(killerSudoku.view(state, 0).over).toBe(true)
    expect(killerSudoku.view(state, 0).standings[0].place).toBe(2)
  })

  it('shares one grid in co-op', () => {
    let state = killerSudoku.init(2, seededRng(7), { mode: 'coop' })
    state = killerSudoku.apply(
      state,
      1,
      { type: 'enter', cell: 40, digit: 5 },
      rng,
    )!
    expect(boardOf(state, 0).entries[40]).toBe(5)
    expect(killerSudoku.view(state, 0).boardOf).toBeNull()
    // Player 0 can change what player 1 entered.
    state = killerSudoku.apply(state, 0, { type: 'erase', cell: 40 }, rng)!
    expect(boardOf(state, 1).entries[40]).toBeNull()
    state = solve(state, 0, 40)
    state = solve(state, 1)
    const view = killerSudoku.view(state, null)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'won')).toBe(true)
    expect(killerSudoku.toAct(state)).toEqual([])
  })
})
