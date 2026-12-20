import { describe, expect, it } from 'vitest'
import type { Difficulty } from '../shared/difficulty'
import {
  applyPlan,
  chooseShot,
  DIFFICULTIES,
  pots,
  TRIAL_BUDGET,
  WOBBLE,
} from './ai'
import {
  canPlace,
  canShoot,
  legalTargets,
  mustCall,
  newRack,
  other,
  resolve,
  type Game,
  type Seat,
} from './game'
import {
  BALL_DIAMETER,
  DEGREE,
  HEAD_STRING,
  runToRest,
  strike,
  unit,
} from './table'
import { layout, SOLIDS } from './testing'
import { seededRng } from '../shared/random'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** Full racks simulate a lot of shots; this is a generous ceiling. */
const PLAYOUT_TIMEOUT_MS = 60_000

/** Plans a shot, plays it on the real table and applies the rules. */
function play(game: Game, level: Difficulty, seed: number) {
  const plan = chooseShot(game, level, seededRng(seed))
  const ready = applyPlan(game, plan)
  const shot = runToRest(strike(ready.balls, plan.aim, plan.power))
  return { plan, ready, shot, game: resolve(ready, shot, seededRng(seed + 1)) }
}

const angle = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) / DEGREE

/** The position the doc's "Hard finds a pot" case uses. */
const potOn = () =>
  layout({
    cue: [10, 60],
    balls: { 12: [38, 12], 3: [40, 80], 5: [20, 30], 9: [30, 50], 8: [44, 88] },
    groups: SOLIDS,
    turn: 1,
  })

describe('the difficulty list', () => {
  it('offers the four levels, and never promises Hard is unbeatable', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).toMatch(/beatable/)
    expect(hard.blurb).not.toMatch(/perfect|unbeatable/i)
  })

  it('wobbles less as the level rises, and bounds the trial shots', () => {
    expect(WOBBLE['very-easy']).toBe(6)
    expect(WOBBLE.hard).toBeLessThan(WOBBLE.medium)
    expect(TRIAL_BUDGET).toMatchObject({ medium: 6, hard: 30 })
  })
})

describe('chooseShot', () => {
  it('Very Easy rolls straight at a ball it may hit, with no pocket in mind', () => {
    const game = potOn()
    for (let seed = 1; seed <= 10; seed++) {
      const plan = chooseShot(game, 'very-easy', seededRng(seed))
      const cue = game.balls[0]
      const off = Math.min(
        ...legalTargets(game).map((t) =>
          angle(plan.aim, unit(t.x - cue.x, t.y - cue.y)),
        ),
      )
      expect(off).toBeLessThanOrEqual(WOBBLE['very-easy'] + 1e-6)
      expect(plan.call).toBeNull()
    }
  })

  it('Hard finds a pot and keeps shooting', () => {
    let kept = 0
    for (let seed = 1; seed <= 5; seed++) {
      const { game } = play(potOn(), 'hard', seed)
      if (game.report?.kept && !game.report.foul && game.turn === 1) kept++
    }
    // The wobble can still cost it a shot now and then, but not usually.
    expect(kept).toBeGreaterThanOrEqual(4)
  })

  it('Easy plays the easiest straight pot', () => {
    const game = potOn()
    const plan = chooseShot(game, 'easy', seededRng(1))
    expect(angle(plan.aim, pots(game)[0].aim)).toBeLessThanOrEqual(
      WOBBLE.easy + 1e-6,
    )
  })

  it.each(LEVELS)('%s calls its pocket for the 8', (level) => {
    const game = layout({
      cue: [24, 40],
      balls: { 8: [38, 16], 2: [10, 20], 6: [42, 85] },
      groups: SOLIDS,
      turn: 1,
    })
    expect(mustCall(game)).toBe(true)
    const plan = chooseShot(game, level, seededRng(4))
    expect(plan.call).not.toBeNull()
    expect(canShoot(applyPlan(game, plan))).toBe(true)
  })

  it('Hard drops the 8 in the pocket it called', () => {
    const game = layout({
      cue: [24, 40],
      balls: { 8: [38, 16], 2: [10, 20], 6: [42, 85] },
      groups: SOLIDS,
      turn: 1,
    })
    const { game: after } = play(game, 'hard', 4)
    expect(after.over).toMatchObject({ winner: 1, reason: 'called-pocket' })
  })

  it('with ball in hand, Hard places the cue ball for a pot', () => {
    const game = layout({
      cue: [25, 87.5],
      balls: {
        10: [30, 30],
        13: [12, 70],
        2: [40, 80],
        4: [20, 20],
        8: [44, 92],
      },
      groups: SOLIDS,
      turn: 1,
      inHand: 'anywhere',
    })
    const plan = chooseShot(game, 'hard', seededRng(4))
    expect(plan.place).not.toBeNull()
    expect(canPlace(game, plan.place!.x, plan.place!.y)).toBe(true)
    const placed = applyPlan(game, plan)
    expect(pots(placed).length).toBeGreaterThan(0)

    const { game: after } = play(game, 'hard', 4)
    expect(after.report).toMatchObject({ kept: true, foul: null })
    expect(after.turn).toBe(1)
  })

  it.each(LEVELS)('%s only places the cue ball where it may go', (level) => {
    const game = layout({
      cue: [25, 92],
      balls: {
        3: [25, 80],
        12: [25, 40],
        6: [10, 20],
        14: [40, 30],
        8: [40, 12],
      },
      turn: 1,
      inHand: 'kitchen',
      kitchenRule: true,
    })
    for (let seed = 1; seed <= 5; seed++) {
      const plan = chooseShot(game, level, seededRng(seed))
      expect(plan.place).not.toBeNull()
      expect(plan.place!.y).toBeGreaterThanOrEqual(HEAD_STRING)
      expect(canPlace(game, plan.place!.x, plan.place!.y)).toBe(true)
    }
  })

  it.each(LEVELS)('%s breaks from behind the head string', (level) => {
    const game = newRack(1, seededRng(1))
    const plan = chooseShot(game, level, seededRng(2))
    expect(plan.place!.y).toBeGreaterThanOrEqual(HEAD_STRING)
    expect(canPlace(game, plan.place!.x, plan.place!.y)).toBe(true)
    // Aimed up the table, at the rack.
    expect(plan.aim.y).toBeLessThan(-0.9)
  })

  it('rolls into the nearest ball when no pot is on', () => {
    // Every pocket line is blocked, so there is nothing to pot.
    const game = layout({
      cue: [25, 90],
      balls: {
        3: [25, 50],
        10: [25 - BALL_DIAMETER, 47],
        11: [25 + BALL_DIAMETER, 47],
        12: [25, 47.5 - BALL_DIAMETER],
      },
      groups: SOLIDS,
    })
    expect(pots(game)).toHaveLength(0)
    const plan = chooseShot(game, 'medium', seededRng(1))
    expect(angle(plan.aim, unit(0, -1))).toBeLessThanOrEqual(
      WOBBLE.medium + 1e-6,
    )
  })

  it('is deterministic given its rng', () => {
    for (const level of LEVELS) {
      expect(chooseShot(potOn(), level, seededRng(9))).toEqual(
        chooseShot(potOn(), level, seededRng(9)),
      )
    }
  })

  it('keeps Hard’s thinking quick', () => {
    const game = newRack(0, seededRng(5))
    // Play the break so the table is open and spread, then time a Hard turn.
    const { game: open } = play(game, 'hard', 5)
    const started = performance.now()
    chooseShot(open, 'hard', seededRng(6))
    expect(performance.now() - started).toBeLessThan(2000)
  })
})

describe('computer against computer', () => {
  /**
   * Plays one rack to the end (a stalemate re-rack counts as carrying on).
   * Every state along the way must be one the rules allow.
   */
  function playRack(levels: [Difficulty, Difficulty], seed: number) {
    let game = newRack(0, seededRng(seed))
    let shots = 0
    while (!game.over && shots < 400) {
      const level = levels[game.turn]
      const before = game
      const { ready, game: after } = play(game, level, seed * 1000 + shots)
      // The plan is always legal: a placement only with ball in hand, a
      // call whenever one is needed.
      expect(canShoot(ready)).toBe(true)
      if (before.inHand === null)
        expect(ready.balls[0]).toEqual(before.balls[0])
      game = after
      shots++
      if (!game.over) {
        expect(game.balls[0].down).toBe(false)
        expect([0, 1]).toContain(game.turn)
      }
    }
    return { game, shots }
  }

  const pairs: [Difficulty, Difficulty][] = [
    ['very-easy', 'easy'],
    ['easy', 'medium'],
    ['medium', 'hard'],
    ['hard', 'very-easy'],
  ]

  it.each(pairs)(
    '%s against %s always ends legally',
    (a, b) => {
      for (const seed of [1, 2]) {
        const { game } = playRack([a, b], seed)
        expect(game.over).not.toBeNull()
        const winner: Seat = game.over!.winner
        expect([0, 1]).toContain(winner)
        expect(other(winner)).not.toBe(winner)
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
