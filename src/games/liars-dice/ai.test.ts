import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { atLeast, chanceOf, chooseAction, DIFFICULTIES } from './ai'
import {
  bidProblem,
  callLiar,
  newGame,
  nextRound,
  placeBid,
  seatsFor,
  totalDice,
  withHands,
  type Face,
  type Game,
  type PlayerCount,
  type Seat,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/**
 * A small seeded generator (mulberry32), so play-outs vary but stay
 * reproducible. The win rates asserted below were measured with it.
 */
function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Two players, five dice each: the computer in seat 1 after your bid. */
function afterYourBid(
  computer: number[],
  quantity: number,
  face: Face,
  yours: number[] = [2, 3, 5, 5, 6],
): Game {
  const g = placeBid(withHands(2, 0, [yours, computer]), { quantity, face })
  expect(g.turn).toBe(1)
  return g
}

/**
 * Plays one computer-only game to the end, checking every bid against the
 * rules as it goes. Returns the winner.
 */
function playOut(
  players: PlayerCount,
  levels: readonly Difficulty[],
  rng: Rng,
  first: Seat = 0,
): Seat {
  let g = newGame(players, first, rng, { person: null })
  let actions = 0
  while (g.phase !== 'over') {
    if (g.phase === 'reveal') {
      g = nextRound(g, rng)
      continue
    }
    const action = chooseAction(g, levels[g.turn], rng)
    if (action.kind === 'liar') {
      expect(g.bid).not.toBeNull()
      g = callLiar(g)
    } else {
      expect(bidProblem(g.bid, action.bid, totalDice(g))).toBeNull()
      g = placeBid(g, action.bid)
    }
    // A round can only climb so far before the quantity runs out.
    expect(++actions).toBeLessThan(5_000)
  }
  expect(g.winner).not.toBeNull()
  expect(g.counts.filter((c) => c > 0)).toHaveLength(1)
  return g.winner!
}

/** Seat 0's share of `games` two-player games, alternating who opens. */
function winRate(a: Difficulty, b: Difficulty, games: number): number {
  let wins = 0
  for (let i = 0; i < games; i++) {
    const first = (i % 2) as Seat
    if (playOut(2, [a, b], seeded(i + 1), first) === 0) wins += 1
  }
  return wins / games
}

describe('the odds', () => {
  it('computes binomial tails', () => {
    expect(atLeast(5, 0, 1 / 3)).toBe(1)
    expect(atLeast(5, 6, 1 / 3)).toBe(0)
    expect(atLeast(1, 1, 1 / 3)).toBeCloseTo(1 / 3)
    expect(atLeast(4, 1, 1 / 3)).toBeCloseTo(1 - (2 / 3) ** 4)
  })

  it('never looks at a hidden cup', () => {
    // Same own dice, wildly different hidden dice: the same estimate.
    const a = afterYourBid([2, 3, 4, 4, 6], 3, 4, [2, 2, 2, 2, 2])
    const b = afterYourBid([2, 3, 4, 4, 6], 3, 4, [4, 4, 4, 1, 1])
    expect(chanceOf(a, 1, { quantity: 5, face: 4 }, true)).toBe(
      chanceOf(b, 1, { quantity: 5, face: 4 }, true),
    )
    for (const level of LEVELS) {
      expect(chooseAction(a, level, firstChoice)).toEqual(
        chooseAction(b, level, firstChoice),
      )
    }
  })
})

describe('Very Easy', () => {
  it('bids legally but at random, always the smallest for its face', () => {
    const g = afterYourBid([2, 3, 4, 5, 6], 3, 4)
    const seen = new Set<string>()
    for (let i = 0; i < 40; i++) {
      // Values at or above the 1-in-4 call chance always bid.
      const values = [0.3 + (i % 7) * 0.1, (i % 6) / 6]
      let n = 0
      const action = chooseAction(g, 'very-easy', () => values[n++ % 2])
      expect(action.kind).toBe('bid')
      if (action.kind !== 'bid') continue
      expect(bidProblem(g.bid, action.bid, 10)).toBeNull()
      seen.add(`${action.bid.quantity}x${action.bid.face}`)
    }
    // Every face's smallest raise after "3 fours", and nothing else.
    expect([...seen].sort()).toEqual(['2x1', '3x5', '3x6', '4x2', '4x3', '4x4'])
  })

  it('sometimes calls Liar for no good reason', () => {
    // Its own dice support the bid completely, and it still calls.
    const g = afterYourBid([1, 4, 4, 4, 4], 2, 4)
    expect(chooseAction(g, 'very-easy', firstChoice)).toEqual({ kind: 'liar' })
  })

  it('never calls before there is a bid', () => {
    const g = withHands(2, 1, [
      [2, 3, 5, 5, 6],
      [2, 3, 4, 5, 6],
    ])
    expect(chooseAction(g, 'very-easy', firstChoice).kind).toBe('bid')
  })
})

describe('Easy', () => {
  it('calls Liar on an obvious overbid', () => {
    // It holds no fours and expects under two among your five dice.
    const g = afterYourBid([2, 3, 5, 6, 6], 8, 4)
    expect(chooseAction(g, 'easy', firstChoice)).toEqual({ kind: 'liar' })
  })

  it('raises on the face it holds most of when a bid is modest', () => {
    const g = afterYourBid([3, 3, 3, 5, 6], 2, 4)
    expect(chooseAction(g, 'easy', firstChoice)).toEqual({
      kind: 'bid',
      bid: { quantity: 3, face: 3 },
    })
  })
})

describe('Medium', () => {
  it('calls Liar on a bid its dice make unlikely', () => {
    const g = afterYourBid([2, 3, 4, 4, 6], 6, 5)
    expect(chooseAction(g, 'medium', firstChoice)).toEqual({ kind: 'liar' })
  })

  it('raises when its own dice support the bid', () => {
    // A one and three fours: four fours in its own cup.
    const g = afterYourBid([1, 4, 4, 4, 6], 3, 4)
    expect(chooseAction(g, 'medium', firstChoice)).toEqual({
      kind: 'bid',
      bid: { quantity: 4, face: 4 },
    })
  })

  it('opens on its best face, as high as is still 60% likely', () => {
    const g = withHands(2, 1, [
      [2, 3, 5, 5, 6],
      [1, 5, 5, 5, 2],
    ])
    const action = chooseAction(g, 'medium', firstChoice)
    expect(action).toEqual({ kind: 'bid', bid: { quantity: 5, face: 5 } })
    if (action.kind !== 'bid') return
    expect(chanceOf(g, 1, action.bid, true)).toBeGreaterThanOrEqual(0.6)
    expect(chanceOf(g, 1, { quantity: 6, face: 5 }, true)).toBeLessThan(0.6)
  })

  it('behaves the same way every time in the same position', () => {
    const g = afterYourBid([2, 3, 4, 4, 6], 4, 4)
    for (const level of ['medium', 'hard'] as const) {
      expect(chooseAction(g, level, () => 0)).toEqual(
        chooseAction(g, level, () => 0.99),
      )
    }
  })
})

describe('Hard', () => {
  it('reads your bid as information, so a bluff can steer it', () => {
    // You hold no fours at all and bid three of them. Hard believes you hold
    // one, so it rates fours higher than its own dice alone would…
    const g = afterYourBid([2, 3, 4, 4, 6], 3, 4, [2, 3, 5, 5, 6])
    const bid = { quantity: 4, face: 4 as Face }
    expect(chanceOf(g, 1, bid, true)).toBeGreaterThan(
      chanceOf(g, 1, bid, false),
    )
    // …and raises on fours, into a bid of four that is false: there are two.
    expect(chooseAction(g, 'hard', firstChoice)).toEqual({ kind: 'bid', bid })
    const called = callLiar(placeBid(g, bid))
    expect(called.reveal).toMatchObject({ stands: false, loser: 1 })
  })

  it('still calls Liar when the numbers are hopeless', () => {
    const g = afterYourBid([2, 3, 5, 6, 6], 8, 4)
    expect(chooseAction(g, 'hard', firstChoice)).toEqual({ kind: 'liar' })
  })
})

describe('every level', () => {
  it('has a difficulty option, and Hard does not promise to win', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).not.toMatch(/perfect|never loses|unbeatable/i)
  })

  it.each(LEVELS)('%s calls Liar when no higher bid exists', (level) => {
    let g = withHands(2, 0, [[6], [1]])
    g = placeBid(g, { quantity: 2, face: 6 })
    g = placeBid(g, { quantity: 2, face: 1 })
    expect(chooseAction(g, level, firstChoice)).toEqual({ kind: 'liar' })
  })

  it('bids legally and ends every computer-only game with one winner', () => {
    let seed = 1
    for (const players of [2, 3, 4] as const) {
      for (const a of LEVELS) {
        for (const b of LEVELS) {
          for (let i = 0; i < 3; i++) {
            const levels = seatsFor(players).map((s) => (s % 2 ? b : a))
            const first = (i % players) as Seat
            playOut(players, levels, seeded(seed++), first)
          }
        }
      }
    }
  })
})

describe('the ladder', () => {
  // Measured over 10,000 games each: Easy beats Very Easy about 99% of the
  // time, Medium beats Easy about 70%, and Hard beats Medium about 52% --
  // more often than not, as the doc asks, but not by much: Liar's Dice is a
  // game of hidden dice and no level can promise to win.
  it('has Easy beat Very Easy', () => {
    expect(winRate('easy', 'very-easy', 500)).toBeGreaterThan(0.9)
  })

  it('has Medium beat Easy clearly', () => {
    expect(winRate('medium', 'easy', 1000)).toBeGreaterThan(0.6)
  })

  it('has Hard beat Medium more often than not', () => {
    expect(winRate('hard', 'medium', 2000)).toBeGreaterThan(0.5)
  })
})
