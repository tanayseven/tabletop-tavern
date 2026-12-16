import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import {
  chooseShot,
  HARD_TRIALS,
  makePlanner,
  MEDIUM_TRIALS,
  simulate,
} from './ai'
import { BOTTOM_RIGHT, onLine, parked, QUEEN_ON_SPOT } from './fixtures'
import {
  aimDirection,
  BASE_Y,
  COIN_RADIUS,
  firstFree,
  MAX_AIM,
  newMatch,
  nextBoard,
  onBoard,
  runToRest,
  strike,
  STRIKER_RADIUS,
  strikerFits,
  X_MAX,
  X_MIN,
  gameOf,
  type Game,
  type Shot,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Always the middle: no wobble in aim or power. */
const steady: Rng = () => 0.5

/** The computer, Black on the top seat, with a black coin lined up. */
const LINED = onLine(1, 540, BOTTOM_RIGHT, 300)
function linedUp(extra: Omit<Partial<Game>, 'pieces'> = {}, blacks = 8): Game {
  return gameOf({
    pieces: [['B', ...LINED], ...parked(9, blacks), QUEEN_ON_SPOT],
    turn: 1,
    ...extra,
  })
}

function expectLegal(game: Game, shot: Shot) {
  expect(shot.x).toBeGreaterThanOrEqual(X_MIN)
  expect(shot.x).toBeLessThanOrEqual(X_MAX)
  if (firstFree(game, game.turn) !== null) {
    expect(strikerFits(game, game.turn, shot.x)).toBe(true)
  }
  expect(Math.abs(shot.angle)).toBeLessThanOrEqual(MAX_AIM)
  expect(strike(game, shot)).not.toBe(game)
}

/** Distance from a point to the striker's line of travel. */
function missBy(seat: 0 | 1, shot: Shot, [px, py]: [number, number]) {
  const [dx, dy] = aimDirection(seat, shot.angle)
  const vx = px - shot.x
  const vy = py - BASE_Y[seat]
  return Math.abs(vx * dy - vy * dx)
}

describe('the computer', () => {
  it('breaks straight at the pack', () => {
    for (const level of LEVELS) {
      const game = newMatch(1)
      const shot = chooseShot(game, level, steady)
      expect(shot.angle).toBe(0)
      expect(runToRest(strike(game, shot)).breakDone).toBe(true)
    }
  })

  it('strikes Very Easy in a random forward direction', () => {
    const game = linedUp()
    const shots = [1, 2, 3, 4].map((s) =>
      chooseShot(game, 'very-easy', seeded(s)),
    )
    for (const shot of shots) expectLegal(game, shot)
    expect(new Set(shots.map((s) => s.angle)).size).toBeGreaterThan(1)
  })

  it('aims Easy at one of its own coins lined up with a pocket', () => {
    const game = linedUp()
    const shot = chooseShot(game, 'easy', steady)
    expectLegal(game, shot)
    expect(missBy(1, shot, LINED)).toBeLessThan(COIN_RADIUS + STRIKER_RADIUS)
  })

  it('pockets a simple lined-up coin at Medium', () => {
    const game = linedUp()
    const after = simulate(game, chooseShot(game, 'medium', seeded(1)))
    expect(onBoard(after, 'B')).toBeLessThan(9)
    expect(after.turn).toBe(1)
  })

  it('covers the queen at Hard when it has the chance', () => {
    for (const seed of [1, 2, 3]) {
      const game = linedUp({ queen: { state: 'pending', by: 1 } }, 4)
      const after = simulate(game, chooseShot(game, 'hard', seeded(seed)))
      expect(after.queen).toEqual({ state: 'covered', by: 1 })
    }
  })

  it('bounds the trial strokes each level plays out', () => {
    const game = runToRest(strike(newMatch(), { x: 370, angle: 0, power: 100 }))
    for (const [level, cap] of [
      ['very-easy', 0],
      ['easy', 0],
      ['medium', MEDIUM_TRIALS],
      ['hard', HARD_TRIALS],
    ] as const) {
      const planner = makePlanner(game, level, seeded(1))
      while (!planner.next(1000)) {
        // Finishes within the budget.
      }
      expect(planner.trials).toBeLessThanOrEqual(cap)
    }
  })

  it('plans a few trial strokes at a time', () => {
    const game = runToRest(strike(newMatch(), { x: 370, angle: 0, power: 100 }))
    const planner = makePlanner(game, 'hard', seeded(1))
    expect(planner.next(6)).toBe(false)
    expect(planner.trials).toBe(6)
    expect(planner.shot).toBeNull()
  })

  it('chooses the same shot from the same position and seed', () => {
    const game = linedUp()
    expect(chooseShot(game, 'hard', seeded(9))).toEqual(
      chooseShot(game, 'hard', seeded(9)),
    )
  })
})

describe('computer against computer', () => {
  /** Plays a whole match, checking every stroke is legal. */
  function playMatch(first: Difficulty, second: Difficulty, seed: number) {
    const rng = seeded(seed)
    let game = newMatch(seed % 2 === 0 ? 0 : 1)
    let strokes = 0
    while (!game.matchOver) {
      if (game.boardOver) {
        game = nextBoard(game)
        continue
      }
      const level = game.turn === 0 ? first : second
      const shot = chooseShot(game, level, rng)
      expectLegal(game, shot)
      game = runToRest(strike(game, shot))
      for (const kind of ['W', 'B'] as const) {
        expect(onBoard(game, kind)).toBeLessThanOrEqual(9)
      }
      expect(onBoard(game, 'Q')).toBeLessThanOrEqual(1)
      expect(onBoard(game, 'S')).toBe(0)
      strokes++
      expect(strokes).toBeLessThan(10_000)
    }
    return game
  }

  const PAIRS: [Difficulty, Difficulty][] = [
    ['very-easy', 'easy'],
    ['easy', 'medium'],
    ['medium', 'hard'],
    ['hard', 'very-easy'],
  ]

  it.each(PAIRS)(
    '%s against %s always ends a match legally',
    (a, b) => {
      for (const seed of [1, 2]) {
        const game = playMatch(a, b, seed)
        const [p, q] = game.scores
        expect(game.matchOver).not.toBeNull()
        expect(Math.max(p, q)).toBeGreaterThan(0)
      }
    },
    60_000,
  )
})
