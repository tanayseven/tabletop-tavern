import { describe, expect, it } from 'vitest'
import { newGame } from './game'
import { memoryMatch, type OnlineState } from './net'
import { PRACTICE } from './testing'

const rng0 = () => 0

/**
 * The practice layout, by row:
 *   Star  Moon  Sun     Heart
 *   Spade Club  Diamond Anchor
 *   Moon  Star  Heart   Sun
 *   Club  Spade Anchor  Diamond
 * Cards 0 and 9 are the Stars, 1 and 8 the Moons.
 */
function practice(players: 1 | 2 = 2): OnlineState {
  return { game: newGame(PRACTICE, players, 0), starter: 0 }
}

function turns(state: OnlineState, ...moves: [number, number][]) {
  for (const [player, index] of moves) {
    const next = memoryMatch.apply(state, player, { type: 'turn', index }, rng0)
    if (!next) throw new Error(`player ${player} can't turn ${index}`)
    state = next
  }
  return state
}

describe('online Memory Match', () => {
  it('deals the board size the host picked, and flips for the starter', () => {
    expect(memoryMatch.init(2, rng0, { size: '4' }).game.layout).toHaveLength(
      16,
    )
    const large = memoryMatch.init(2, () => 0.9, { size: '6' })
    expect(large.game.layout).toHaveLength(36)
    expect(large.starter).toBe(1)
    expect(memoryMatch.toAct(large)).toEqual([1])
    expect(memoryMatch.init(1, () => 0.9, { size: '4' }).starter).toBe(0)
  })

  it('claims a match and keeps the turn', () => {
    const state = turns(practice(), [0, 0], [0, 9])
    expect(state.game.owner[0]).toBe(0)
    expect(state.game.scores).toEqual([1, 0])
    expect(memoryMatch.toAct(state)).toEqual([0])
  })

  it('leaves a mismatch face up until the next player turns a card', () => {
    let state = turns(practice(), [0, 0], [0, 1])
    expect(state.game.pending).toBe(true)
    expect(memoryMatch.toAct(state)).toEqual([1])
    const shown = memoryMatch.view(state, null)
    expect(shown.cards[0].face).toBe(0)
    expect(shown.cards[1].face).toBe(1)
    // The one who missed may not go again.
    expect(
      memoryMatch.apply(state, 0, { type: 'turn', index: 2 }, rng0),
    ).toBeNull()

    // Player 1's first card turns the pair back, then turns over; it may even
    // be one of the pair.
    state = turns(state, [1, 1])
    const view = memoryMatch.view(state, null)
    expect(view.pending).toBe(false)
    expect(view.cards[0].face).toBeNull()
    expect(view.cards[1]).toEqual({ face: 1, owner: null, up: true })
    expect(memoryMatch.toAct(state)).toEqual([1])
  })

  it('lets a solo player carry on after a mismatch', () => {
    const state = turns(practice(1), [0, 0], [0, 1], [0, 2])
    expect(state.game.up).toEqual([2])
  })

  it('refuses moves out of turn, onto claimed or face-up cards, and malformed ones', () => {
    const state = turns(practice(), [0, 0], [0, 9], [0, 1])
    for (const action of [
      null,
      'turn',
      { type: 'turn' },
      { type: 'turn', index: -1 },
      { type: 'turn', index: 16 },
      { type: 'turn', index: 1.5 },
      { type: 'turn', index: '2' },
      { type: 'turn', index: 0 },
      { type: 'turn', index: 1 },
      { type: 'again' },
    ]) {
      expect(
        memoryMatch.apply(state, 0, action, rng0),
        JSON.stringify(action),
      ).toBeNull()
    }
    expect(
      memoryMatch.apply(state, 1, { type: 'turn', index: 2 }, rng0),
    ).toBeNull()
  })

  it('ends when the last pair is claimed, and deals again with the same starter', () => {
    // Pairs in the practice layout: [0,9] [1,8] [2,11] [3,10] [4,13] [5,12]
    // [6,15] [7,14].
    const state = turns(
      practice(),
      [0, 0],
      [0, 9],
      [0, 1],
      [0, 8],
      [0, 2],
      [0, 11],
      [0, 3],
      [0, 10],
      [0, 4],
      [0, 13],
      [0, 5],
      [0, 12],
      [0, 6],
      [0, 15],
      [0, 7],
      [0, 14],
    )
    expect(memoryMatch.view(state, 1).over).toBe(true)
    expect(state.game.scores).toEqual([8, 0])
    expect(memoryMatch.toAct(state)).toEqual([0, 1])
    expect(
      memoryMatch.apply(state, 0, { type: 'turn', index: 0 }, rng0),
    ).toBeNull()
    const again = memoryMatch.apply(state, 1, { type: 'again' }, () => 0.3)!
    expect(again.game.owner.every((o) => o === null)).toBe(true)
    expect(again.game.turn).toBe(0)
    expect(again.game.scores).toEqual([0, 0])
  })

  it('never shows a face-down card to anyone', () => {
    const state = turns(practice(), [0, 0], [0, 9], [0, 1])
    for (const viewer of [0, 1, null]) {
      const view = memoryMatch.view(state, viewer)
      const faces = view.cards.map((c) => c.face)
      expect(faces[0]).toBe(0)
      expect(faces[9]).toBe(0)
      expect(faces[1]).toBe(1)
      expect(faces.filter((f) => f !== null)).toHaveLength(3)
      // Nothing else in the view carries the layout.
      expect(JSON.stringify(view)).not.toContain('layout')
      expect(JSON.parse(JSON.stringify(view))).toEqual(view)
    }
  })

  it('has a computer that remembers only cards it saw, and takes its turn after a mismatch', () => {
    const brain = memoryMatch.computer!
    // Player 0 turned a Moon (1) and a Sun (2) and missed; player 1, the
    // computer, then turns a Moon at 8 and on Hard takes its remembered
    // partner at 1.
    let state = turns(practice(), [0, 1], [0, 2])
    const first = brain.choose(state, 1, 'hard', rng0)
    expect(memoryMatch.apply(state, 1, first, rng0)).not.toBeNull()

    state = turns(practice(), [0, 1], [0, 2], [1, 8])
    expect(brain.choose(state, 1, 'hard', rng0)).toEqual({
      type: 'turn',
      index: 1,
    })
    // Very Easy remembers none of it, and explores a card it doesn't know.
    const blind = brain.choose(state, 1, 'very-easy', rng0) as {
      index: number
    }
    expect(memoryMatch.apply(state, 1, blind, rng0)).not.toBeNull()
  })

  it('leaves Play Again to people', () => {
    const state: OnlineState = {
      ...practice(),
      game: { ...practice().game, owner: PRACTICE.map(() => 0) },
    }
    expect(memoryMatch.computer!.choose(state, 1, 'hard', rng0)).toBeNull()
  })
})
