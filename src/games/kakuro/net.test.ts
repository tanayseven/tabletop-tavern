import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import type { Game } from './game'
import { kakuro, type Board } from './net'
import type { Digit } from './puzzle'

/**
 * The online rules over the real puzzle generator. The host's state is
 * opaque to players, so these tests reach into it only to find the solution
 * a player would be racing towards.
 */

const rng = seededRng(1)

type State = ReturnType<typeof kakuro.init>

const boards = (state: State) =>
  (state as unknown as { boards: Board[] }).boards

const whites = (game: Game) =>
  game.board.white.flatMap((white, i) => (white ? [i] : []))

const darkSquare = (game: Game) => game.board.white.findIndex((w) => !w)

function solve(state: State, player: number, stopShort = 0): State {
  const board = boards(state)[kakuro.view(state, player).boardOf ?? 0]
  const squares = whites(board.game)
  for (const square of squares.slice(0, squares.length - stopShort)) {
    const digit = board.solution[square] as Digit
    state = kakuro.apply(state, player, { type: 'enter', square, digit }, rng)!
  }
  return state
}

const boardOf = (state: State, player: number | null) =>
  kakuro.view(state, player).board as Game

describe('Kakuro online', () => {
  it('offers race or co-op, then a difficulty', () => {
    expect(kakuro.options?.map((o) => o.id)).toEqual(['mode', 'difficulty'])
    expect(kakuro.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('gives every racer the same puzzle at the chosen difficulty', () => {
    const state = kakuro.init(3, seededRng(9), {
      mode: 'race',
      difficulty: 'medium',
    })
    const shapes = [0, 1, 2].map((p) => JSON.stringify(boardOf(state, p)))
    expect(new Set(shapes).size).toBe(1)
    expect(boardOf(state, 0).difficulty).toBe('medium')
    expect(boardOf(state, 0).board.size).toBe(8)
  })

  it('never shows anyone the solution', () => {
    const state = solve(kakuro.init(2, seededRng(3), { mode: 'race' }), 0, 1)
    const solution = JSON.stringify(boards(state)[1].solution)
    for (const player of [0, 1, null]) {
      const view = kakuro.view(state, player)
      expect(Object.keys(view.board as object).sort()).toEqual([
        'board',
        'difficulty',
        'entries',
      ])
      const text = JSON.stringify(view)
      expect(text).not.toContain('solution')
      expect(text).not.toContain(solution)
      // Views cross the network as JSON.
      expect(JSON.parse(text)).toEqual(view)
    }
    // An untouched board's entries are all empty: nothing to give away.
    expect(boardOf(state, 1).entries.every((v) => v === null)).toBe(true)
  })

  it('refuses malformed and illegal moves', () => {
    const state = kakuro.init(1, seededRng(4), { mode: 'race' })
    const game = boardOf(state, 0)
    const dark = darkSquare(game)
    const white = whites(game)[0]
    const size = game.board.size
    for (const action of [
      null,
      'enter',
      { type: 'enter', square: white, digit: 0 },
      { type: 'enter', square: white, digit: 10 },
      { type: 'enter', square: white, digit: 1.5 },
      { type: 'enter', square: white, digit: '1' },
      { type: 'enter', square: size * size, digit: 1 },
      { type: 'enter', square: -1, digit: 1 },
      { type: 'enter', square: '3', digit: 1 },
      { type: 'enter', cell: white, digit: 1 },
      // A clue or blank square holds no digit.
      { type: 'enter', square: dark, digit: 1 },
      // Nothing to erase.
      { type: 'erase', square: white },
      { type: 'erase', square: dark },
      { type: 'nuke' },
    ]) {
      expect(kakuro.apply(state, 0, action, rng)).toBeNull()
    }
    const entered = kakuro.apply(
      state,
      0,
      { type: 'enter', square: white, digit: 1 },
      rng,
    )!
    expect(boardOf(entered, 0).entries[white]).toBe(1)
    // The same digit again changes nothing.
    expect(
      kakuro.apply(entered, 0, { type: 'enter', square: white, digit: 1 }, rng),
    ).toBeNull()
    const erased = kakuro.apply(
      entered,
      0,
      { type: 'erase', square: white },
      rng,
    )
    expect(boardOf(erased!, 0).entries[white]).toBeNull()
  })

  it('measures progress by right digits, not filled squares', () => {
    let state = kakuro.init(1, seededRng(5), { mode: 'race' })
    const board = boards(state)[0]
    const square = whites(board.game)[0]
    const wrong = (((board.solution[square] as number) % 9) + 1) as Digit
    state = kakuro.apply(
      state,
      0,
      { type: 'enter', square, digit: wrong },
      rng,
    )!
    expect(kakuro.view(state, 0).standings[0].progress).toBe(0)
    state = solve(state, 0, 1)
    const progress = kakuro.view(state, 0).standings[0].progress
    expect(progress).toBeGreaterThan(0.9)
    expect(progress).toBeLessThan(1)
  })

  it('ranks the racer who solves first, and locks a solved board', () => {
    let state = kakuro.init(2, seededRng(6), { mode: 'race' })
    state = solve(state, 1)
    const view = kakuro.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(view.standings[0].result).toBeNull()
    expect(kakuro.toAct(state)).toEqual([0])
    const square = whites(boardOf(state, 1))[0]
    expect(kakuro.apply(state, 1, { type: 'erase', square }, rng)).toBeNull()
    state = solve(state, 0)
    expect(kakuro.view(state, 0).over).toBe(true)
    expect(kakuro.view(state, 0).standings[0].place).toBe(2)
  })

  it('shares one board in co-op', () => {
    let state = kakuro.init(2, seededRng(7), { mode: 'coop' })
    const square = whites(boardOf(state, 0))[0]
    state = kakuro.apply(state, 1, { type: 'enter', square, digit: 5 }, rng)!
    expect(boardOf(state, 0).entries[square]).toBe(5)
    expect(kakuro.view(state, 0).boardOf).toBeNull()
    state = solve(state, 0)
    const view = kakuro.view(state, 1)
    expect(view.over).toBe(true)
    expect(view.standings.every((s) => s.result === 'won')).toBe(true)
    expect(kakuro.toAct(state)).toEqual([])
  })
})
