import { describe, expect, it } from 'vitest'
import { seededRng } from '../../lib/net/solo'
import type { Game } from './game'
import { wordSearch as net } from './net'
import type { Placement } from './puzzle'

const rng = seededRng(1)

type State = ReturnType<typeof net.init>

const viewOf = (state: State, player: number | null) =>
  net.view(state, player).board as Game

/** The host's board, read from its own state for the test's sake. */
const hostBoard = (state: State, index = 0): Game =>
  (state as unknown as { boards: Game[] }).boards[index]

const pick = (p: Placement, reverse = false) => ({
  type: 'select',
  from: reverse ? p.cells[p.cells.length - 1] : p.cells[0],
  to: reverse ? p.cells[0] : p.cells[p.cells.length - 1],
})

describe('Word Search online', () => {
  it('offers race or co-op, then difficulty and theme', () => {
    expect(net.options?.map((o) => o.id)).toEqual([
      'mode',
      'difficulty',
      'theme',
    ])
  })

  it('gives every racer the same grid and words', () => {
    const state = net.init(3, rng, {
      mode: 'race',
      difficulty: 'medium',
      theme: 'surprise',
    })
    const [a, b, c] = [0, 1, 2].map((p) => hostBoard(state, p).puzzle)
    expect(b).toEqual(a)
    expect(c).toEqual(a)
    expect(a.difficulty).toBe('medium')
  })

  it('falls back to Easy and a surprise theme for unknown choices', () => {
    const state = net.init(1, rng, {
      mode: 'race',
      difficulty: 'nope',
      theme: 'nope',
    })
    expect(hostBoard(state).puzzle.difficulty).toBe('easy')
  })

  it('shows the words to find but not where the unfound ones are', () => {
    let state = net.init(2, rng, { mode: 'race', difficulty: 'easy' })
    const [first] = hostBoard(state).puzzle.placements
    state = net.apply(state, 0, pick(first), rng)!
    for (const player of [0, 1, null]) {
      const board = viewOf(state, player)
      const found = board.found
      for (const p of board.puzzle.placements) {
        if (found.includes(p.word)) expect(p.cells.length).toBeGreaterThan(0)
        else expect(p.cells).toEqual([])
      }
    }
    expect(viewOf(state, 0).found).toEqual([first.word])
    expect(viewOf(state, 1).found).toEqual([])
  })

  it('refuses malformed selections', () => {
    const state = net.init(1, rng, { mode: 'race', difficulty: 'easy' })
    const cells = hostBoard(state).puzzle.letters.length
    for (const action of [
      null,
      'select',
      { type: 'select' },
      { type: 'select', from: 0 },
      { type: 'select', from: 0, to: cells },
      { type: 'select', from: -1, to: 2 },
      { type: 'select', from: 0.5, to: 2 },
      { type: 'select', from: 3, to: 3 },
      { type: 'tap', from: 0, to: 2 },
    ]) {
      expect(net.apply(state, 0, action, rng)).toBeNull()
    }
  })

  it('finds a word selected backwards, and counts it once', () => {
    let state = net.init(1, rng, { mode: 'race', difficulty: 'easy' })
    const [first] = hostBoard(state).puzzle.placements
    state = net.apply(state, 0, pick(first, true), rng)!
    state = net.apply(state, 0, pick(first), rng)!
    expect(viewOf(state, 0).found).toEqual([first.word])
  })

  it('measures words found, and wins a race for the first to find all', () => {
    let state = net.init(2, rng, { mode: 'race', difficulty: 'easy' })
    const placements = hostBoard(state).puzzle.placements
    placements.forEach((p, i) => {
      expect(net.view(state, 1).standings[1].progress).toBeCloseTo(
        i / placements.length,
      )
      state = net.apply(state, 1, pick(p), rng)!
    })
    const view = net.view(state, 1)
    expect(view.standings[1]).toMatchObject({
      progress: 1,
      result: 'won',
      place: 1,
    })
    expect(view.standings[0].result).toBeNull()
    // Solved, the whole grid is shown, and it takes no more selections.
    expect(
      (view.board as Game).puzzle.placements.every((p) => p.cells.length > 0),
    ).toBe(true)
    expect(net.apply(state, 1, pick(placements[0]), rng)).toBeNull()
  })

  it('shares one grid in co-op, where anyone may find a word', () => {
    let state = net.init(2, rng, { mode: 'coop', difficulty: 'easy' })
    hostBoard(state).puzzle.placements.forEach((p, i) => {
      state = net.apply(state, i % 2, pick(p), rng)!
    })
    for (const player of [0, 1]) {
      const view = net.view(state, player)
      expect(view.over).toBe(true)
      expect(view.standings[player].result).toBe('won')
    }
  })

  it('sends only what JSON can carry', () => {
    const state = net.init(2, rng, { mode: 'race', difficulty: 'hard' })
    const view = net.view(state, 0)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })
})
