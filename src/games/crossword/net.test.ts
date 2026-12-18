import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import type { Puzzle } from './grid'
import { crossword as net, HIDDEN, type Board, type BoardView } from './net'

const rng = seededRng(1)

type State = ReturnType<typeof net.init>

const viewOf = (state: State, player: number | null) =>
  net.view(state, player).board as BoardView

/** The host's puzzle, read from its own state for the test's sake. */
const puzzleOf = (state: State, index = 0): Puzzle =>
  (state as unknown as { boards: Board[] }).boards[index].puzzle

const whiteCells = (puzzle: Puzzle) =>
  puzzle.solution.flatMap((letter, cell) => (letter === null ? [] : [cell]))

const set = (cell: unknown, letter: unknown) => ({ type: 'set', cell, letter })

/** Types every right letter on `player`'s board, in `skip` squares none. */
function fill(state: State, player: number, skip = 0): State {
  const puzzle = puzzleOf(state, player)
  for (const cell of whiteCells(puzzle).slice(skip)) {
    state = net.apply(state, player, set(cell, puzzle.solution[cell]), rng)!
  }
  return state
}

describe('Crossword online', () => {
  it('offers race or co-op, then the three difficulties', () => {
    expect(net.options?.map((o) => o.id)).toEqual(['mode', 'difficulty'])
    expect(net.options?.[1].choices.map((c) => c.id)).toEqual([
      'easy',
      'medium',
      'hard',
    ])
  })

  it('gives every racer the same puzzle at the chosen difficulty', () => {
    const state = net.init(3, rng, { mode: 'race', difficulty: 'medium' })
    const ids = [0, 1, 2].map((p) => puzzleOf(state, p).id)
    expect(new Set(ids).size).toBe(1)
    expect(puzzleOf(state).size).toBe(7)
  })

  it('falls back to Easy for an unknown difficulty', () => {
    const state = net.init(1, rng, { mode: 'race', difficulty: 'fiendish' })
    expect(puzzleOf(state).size).toBe(5)
  })

  it('never shows an answer on an unsolved board', () => {
    let state = net.init(2, rng, { mode: 'race', difficulty: 'easy' })
    // Everything right but the first square.
    state = fill(state, 0, 1)
    const puzzle = puzzleOf(state)
    for (const player of [0, 1, null]) {
      const board = viewOf(state, player)
      expect(board.solved).toBe(false)
      expect(board.puzzle.answers.every((a) => a.word === '')).toBe(true)
      expect(
        board.puzzle.solution.every((l) => l === null || l === HIDDEN),
      ).toBe(true)
      // No answer appears anywhere in what a player is sent, the entries
      // aside (those are the player's own typing).
      const sent = JSON.stringify({ ...board, entries: [] })
      for (const answer of puzzle.answers) {
        expect(sent).not.toContain(`"${answer.word}"`)
      }
    }
  })

  it('refuses malformed letters and black or missing squares', () => {
    const state = net.init(1, rng, { mode: 'race', difficulty: 'easy' })
    const puzzle = puzzleOf(state)
    const white = whiteCells(puzzle)[0]
    const black = puzzle.solution.indexOf(null)
    const bad: unknown[] = [
      null,
      'A',
      { type: 'set' },
      set(white, 'AB'),
      set(white, '1'),
      set(white, 7),
      set(-1, 'A'),
      set(puzzle.solution.length, 'A'),
      set(1.5, 'A'),
      { type: 'erase', cell: white },
      // Erasing an already empty square changes nothing.
      set(white, ''),
    ]
    if (black !== -1) bad.push(set(black, 'A'))
    for (const action of bad) {
      expect(net.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('takes a letter in either case, and erases one', () => {
    let state = net.init(1, rng, { mode: 'race', difficulty: 'easy' })
    const cell = whiteCells(puzzleOf(state))[0]
    state = net.apply(state, 0, set(cell, 'q'), rng)!
    expect(viewOf(state, 0).entries[cell]).toBe('Q')
    state = net.apply(state, 0, set(cell, ''), rng)!
    expect(viewOf(state, 0).entries[cell]).toBe('')
  })

  it('measures filled squares, and only a right grid reaches the end', () => {
    let state = net.init(1, rng, { mode: 'race', difficulty: 'easy' })
    const puzzle = puzzleOf(state)
    const white = whiteCells(puzzle)
    const progress = () => net.view(state, 0).standings[0].progress
    expect(progress()).toBe(0)

    state = net.apply(state, 0, set(white[0], puzzle.solution[white[0]]), rng)!
    expect(progress()).toBeCloseTo(1 / white.length)

    // A full grid with one wrong letter stops short, and is not finished.
    const wrong = puzzle.solution[white[0]] === 'Z' ? 'Y' : 'Z'
    state = net.apply(state, 0, set(white[0], wrong), rng)!
    state = fill(state, 0, 1)
    expect(progress()).toBeLessThan(1)
    expect(net.view(state, 0).standings[0].result).toBeNull()
  })

  it('wins a race for the first to solve, and then shows the answers', () => {
    let state = net.init(2, rng, { mode: 'race', difficulty: 'easy' })
    state = fill(state, 1)
    const view = net.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(view.standings[0].result).toBeNull()
    const board = view.board as BoardView
    expect(board.solved).toBe(true)
    expect(board.puzzle.answers.every((a) => a.word !== '')).toBe(true)
    // A solved board takes no more letters.
    const cell = whiteCells(puzzleOf(state, 1))[0]
    expect(net.apply(state, 1, set(cell, ''), rng)).toBeNull()
    // The other racer's board still hides its answers.
    expect(viewOf(state, 0).puzzle.answers[0].word).toBe('')
  })

  it('shares one grid in co-op, which anyone may fill in', () => {
    let state = net.init(2, rng, { mode: 'coop', difficulty: 'easy' })
    const puzzle = puzzleOf(state)
    const white = whiteCells(puzzle)
    white.forEach((cell, i) => {
      state = net.apply(state, i % 2, set(cell, puzzle.solution[cell]), rng)!
    })
    for (const player of [0, 1]) {
      const view = net.view(state, player)
      expect(view.over).toBe(true)
      expect((view.board as BoardView).solved).toBe(true)
      expect(view.standings[player].result).toBe('won')
    }
  })

  it('sends only what JSON can carry', () => {
    const state = net.init(2, rng, { mode: 'coop', difficulty: 'hard' })
    const view = net.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
