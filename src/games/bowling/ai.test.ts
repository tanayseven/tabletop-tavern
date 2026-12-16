import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  angleTo,
  computerLine,
  hardSpareLine,
  HARD_TRIALS,
  intendedLine,
  keyPin,
  POCKET,
  release,
  WOBBLE,
} from './ai'
import { bowl, newGame, totalOf, type Game } from './game'
import { ALL_PINS, MAX_ANGLE, MAX_BOARD, runRoll, standingAfter } from './lane'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/**
 * Hard's spare search plays a few hundred trial rolls, so whole games with it
 * need room. These are generous multiples, not measurements.
 */
const PLAYOUT_TIMEOUT_MS = 60_000

/** A small seeded generator (mulberry32), so play-outs vary but replay. */
function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One computer delivery, wobble and all, straight through the pin rules. */
function deliver(game: Game, level: Difficulty, rng: Rng): Game {
  const line = computerLine(level, game.standing, rng)
  const roll = runRoll(game.standing, line.board, release(line.angle, rng))
  return bowl(game, standingAfter(roll)).game
}

/** A whole game between computers, one per level given. */
function playOut(levels: Difficulty[], rng: Rng): Game {
  let game = newGame(levels.map((l, i) => `${l} ${i}`))
  let balls = 0
  while (!game.over) {
    game = deliver(game, levels[game.current], rng)
    balls++
    // 21 balls a bowler at the very most.
    expect(balls).toBeLessThanOrEqual(21 * levels.length)
  }
  return game
}

describe('the release wobble', () => {
  it('nudges the aim by up to three quarters of a degree either way', () => {
    expect(release(2, () => 0)).toBeCloseTo(2 - WOBBLE)
    expect(release(2, () => 0.5)).toBeCloseTo(2)
    expect(release(2, () => 0.999999)).toBeCloseTo(2 + WOBBLE)
  })
})

describe('Very Easy', () => {
  it('picks a random line anywhere a person could', () => {
    const rng = seeded(4)
    const lines = Array.from({ length: 200 }, () =>
      computerLine('very-easy', ALL_PINS, rng),
    )
    for (const { board, angle } of lines) {
      expect(Math.abs(board)).toBeLessThanOrEqual(MAX_BOARD)
      expect(Math.abs(angle)).toBeLessThanOrEqual(MAX_ANGLE)
    }
    const boards = new Set(lines.map((l) => l.board))
    expect(boards.size).toBeGreaterThan(20)
  })

  it('throws gutter balls', () => {
    const rng = seeded(5)
    let gutters = 0
    for (let i = 0; i < 100; i++) {
      const line = computerLine('very-easy', ALL_PINS, rng)
      if (runRoll(ALL_PINS, line.board, line.angle).ball.gutter) gutters++
    }
    expect(gutters).toBeGreaterThan(5)
  })
})

describe('Easy', () => {
  it('aims at the head pin from near the centre on a full rack', () => {
    expect(intendedLine('easy', ALL_PINS)).toEqual({ board: 0, angle: 0 })
    const rng = seeded(2)
    for (let i = 0; i < 200; i++) {
      const { board } = computerLine('easy', ALL_PINS, rng)
      expect(Math.abs(board)).toBeLessThanOrEqual(3)
    }
  })

  it('aims at the middle of the standing pins on a spare', () => {
    const line = intendedLine('easy', [7, 10])
    expect(line.board).toBe(0)
    expect(line.angle).toBeCloseTo(0)
    expect(intendedLine('easy', [6, 10]).angle).toBeCloseTo(angleTo(0, 15))
  })

  it('is off by a degree or two most of the time', () => {
    const rng = seeded(3)
    const errors = Array.from({ length: 400 }, () =>
      Math.abs(computerLine('easy', ALL_PINS, rng).angle),
    )
    const within2 = errors.filter((e) => e <= 2).length / errors.length
    expect(within2).toBeGreaterThan(0.6)
    expect(errors.some((e) => e > 0.5)).toBe(true)
  })
})

describe('Medium', () => {
  it('plays the pocket line on a full rack', () => {
    expect(intendedLine('medium', ALL_PINS)).toEqual(POCKET)
    const rng = seeded(2)
    for (let i = 0; i < 200; i++) {
      const { board, angle } = computerLine('medium', ALL_PINS, rng)
      expect(board).toBeGreaterThanOrEqual(9)
      expect(board).toBeLessThanOrEqual(11)
      expect(Math.abs(angle - POCKET.angle)).toBeLessThan(3)
    }
  })

  it('aims at the standing pin nearest the bowler on a spare', () => {
    expect(keyPin([3, 6, 10])).toBe(3)
    expect(keyPin([7, 10])).toBe(7)
    const line = intendedLine('medium', [3, 6, 10])
    // From the other side of the lane, angled across to the 3.
    expect(line.board).toBeLessThan(0)
    expect(line.angle).toBeGreaterThan(0)
  })
})

describe('Hard', () => {
  it('always starts 10 boards right and aims tightly at the pocket', () => {
    const rng = seeded(2)
    const angles: number[] = []
    for (let i = 0; i < 200; i++) {
      const { board, angle } = computerLine('hard', ALL_PINS, rng)
      expect(board).toBe(10)
      angles.push(angle)
    }
    const near = angles.filter((a) => Math.abs(a - POCKET.angle) <= 0.5)
    expect(near.length / angles.length).toBeGreaterThan(0.9)
  })

  it('works out a line that converts the 10 pin', () => {
    const line = hardSpareLine([10])
    expect(line).toEqual({ board: 0, angle: 6 })
    expect(standingAfter(runRoll([10], line.board, line.angle))).toEqual([])
  })

  it('bounds its spare search', () => {
    expect(HARD_TRIALS).toBe(7 * 25 * 3)
  })

  it('strikes most of the time, but nowhere near always', () => {
    const rng = seeded(11)
    let strikes = 0
    const n = 200
    for (let i = 0; i < n; i++) {
      const line = computerLine('hard', ALL_PINS, rng)
      const roll = runRoll(ALL_PINS, line.board, release(line.angle, rng))
      if (standingAfter(roll).length === 0) strikes++
    }
    expect(strikes / n).toBeGreaterThan(0.4)
    expect(strikes / n).toBeLessThan(0.9)
  })
})

describe('whole games', () => {
  it.each(LEVELS)(
    '%s plays a game that ends legally',
    (level) => {
      const game = playOut([level], seeded(LEVELS.indexOf(level) + 1))
      const total = totalOf(game.bowlers[0])
      expect(total).toBeGreaterThanOrEqual(0)
      expect(total).toBeLessThanOrEqual(300)
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it(
    'plays a four-way game between every level to the end',
    () => {
      const game = playOut(LEVELS, seeded(99))
      expect(game.over).toBe(true)
      for (const b of game.bowlers) {
        expect(b.rolls.length).toBeGreaterThanOrEqual(11)
        expect(b.rolls.length).toBeLessThanOrEqual(21)
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it(
    'ranks the levels: Hard outscores Very Easy across a few games',
    () => {
      const rng = seeded(7)
      let veryEasy = 0
      let hard = 0
      for (let i = 0; i < 3; i++) {
        const game = playOut(['very-easy', 'hard'], rng)
        veryEasy += totalOf(game.bowlers[0])
        hard += totalOf(game.bowlers[1])
      }
      expect(hard).toBeGreaterThan(veryEasy)
      // Strong but beatable: not a run of perfect games.
      expect(hard).toBeLessThan(900)
    },
    PLAYOUT_TIMEOUT_MS,
  )
})

describe('typical scores', () => {
  /** The middle game of `n` solo games at `level`. */
  function median(level: Difficulty, n: number, seed: number): number {
    const rng = seeded(seed)
    const totals = Array.from({ length: n }, () =>
      totalOf(playOut([level], rng).bowlers[0]),
    ).sort((a, b) => a - b)
    return totals[Math.floor(n / 2)]
  }

  // The design page's typical ranges, checked at their middle game: Very
  // Easy 60 to 130, Easy 90 to 170, Medium 100 to 200. Hard's search makes it
  // too slow to sample here; its strike rate is pinned above.
  it.each([
    ['very-easy', 60, 130],
    ['easy', 90, 170],
    ['medium', 100, 200],
  ] as const)(
    '%s typically scores between %i and %i',
    (level, lo, hi) => {
      const m = median(level, 21, 5)
      expect(m).toBeGreaterThanOrEqual(lo)
      expect(m).toBeLessThanOrEqual(hi)
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
