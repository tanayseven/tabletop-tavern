import { describe, expect, it } from 'vitest'
import {
  chooseShot,
  clearLine,
  DIFFICULTIES,
  HARD_LINES,
  HARD_STRENGTHS,
  planShot,
  routeTarget,
  type Difficulty,
} from './ai'
import { HOLES, holesFor, parOf } from './course'
import {
  MAX_STROKES,
  newGame,
  PICKUP_SCORE,
  step,
  strike,
  totalOf,
  type Game,
} from './game'
import { rollOut, position } from './testing'
import { seededRng } from '../shared/random'

/** The pause, in frames, before a computer strikes: about 0.75 s. */
const DELAY = 90

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/**
 * Plays a computer's stroke the way the page does: plan for the frame it will
 * strike on, wait out the pause (the gates moving all the while), strike.
 */
function computerStroke(game: Game, level: Difficulty, rng = seededRng(1)) {
  const shot = chooseShot(game, level, game.frame + DELAY, rng)
  let g = game
  for (let i = 0; i < DELAY; i++) g = step(g).game
  return { shot, ...rollOut(strike(g, shot.angle, shot.power)) }
}

/** A whole round with every seat a computer; returns the finished game. */
/**
 * Whole rounds and seed sweeps play thousands of strokes through the real
 * rules; alone they take a second or two, but alongside the rest of the suite
 * they can pass the default five seconds.
 */
const SLOW_MS = 60_000

function playRound(levels: Difficulty[], holes: number[], seed: number) {
  const rng = seededRng(seed)
  let game = newGame({ players: levels.length, holes })
  let strokes = 0
  while (game.phase !== 'over') {
    const level = levels[game.order[game.turn]]
    game = computerStroke(game, level, rng).game
    strokes += 1
    // Every stroke ends a hole or leaves the ball at rest: never stuck.
    expect(game.phase).not.toBe('rolling')
    expect(strokes).toBeLessThanOrEqual(levels.length * holes.length * 6)
  }
  return game
}

const bearing = (angle: number) =>
  ((((angle * 180) / Math.PI + 90) % 360) + 360) % 360

describe('DIFFICULTIES', () => {
  it('lists the four levels from least to most challenging', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })

  it('never promises an unbeatable Hard', () => {
    const hard = DIFFICULTIES.find((d) => d.id === 'hard')!
    expect(hard.blurb).not.toMatch(/never loses|unbeatable|plays perfectly/i)
  })
})

describe('route finding', () => {
  it('sees the cup down a straight lane', () => {
    expect(routeTarget(HOLES[0], HOLES[0].tee)).toEqual({
      point: HOLES[0].cup,
      cup: true,
    })
  })

  it('aims round the water rather than across it', () => {
    const water = HOLES[2]
    expect(clearLine(water, water.tee, water.cup)).toBe(false)
    expect(routeTarget(water, water.tee).cup).toBe(false)
  })

  it('sees round the Dog-leg only from the corner', () => {
    const dogleg = HOLES[1]
    expect(routeTarget(dogleg, dogleg.tee).point).toEqual(dogleg.route[0])
    expect(routeTarget(dogleg, { x: 22, y: 22 }).cup).toBe(true)
  })
})

describe('the computer players', () => {
  it('Very Easy putts straight at the cup, even across water', () => {
    const { shot, events } = computerStroke(position({ hole: 2 }), 'very-easy')
    // Within its wobble of dead ahead, which is straight up from the tee.
    expect(
      Math.min(bearing(shot.angle), 360 - bearing(shot.angle)),
    ).toBeLessThan(25)
    expect(events.map((e) => e.kind)).toEqual(['water'])
  })

  it('Easy plays round the water', () => {
    const { shot, game, events } = computerStroke(position({ hole: 2 }), 'easy')
    expect(bearing(shot.angle)).toBeGreaterThan(45)
    expect(bearing(shot.angle)).toBeLessThan(90)
    expect(events.map((e) => e.kind)).toEqual(['stopped'])
    expect(game.ball.x).toBeGreaterThan(68)
  })

  it('Easy under-hits the ramp', () => {
    const { game } = computerStroke(position({ hole: 4 }), 'easy', seededRng(2))
    expect(game.hole).toBe(4)
    expect(game.ball.y).toBeGreaterThan(60)
  })

  it('Medium allows for the ramp', () => {
    const easy = computerStroke(position({ hole: 4 }), 'easy', seededRng(2))
    const medium = computerStroke(position({ hole: 4 }), 'medium', seededRng(2))
    expect(medium.shot.power).toBeGreaterThan(easy.shot.power)
    // With this seed it is a hole in one.
    expect(medium.events[0]).toMatchObject({ kind: 'holed', score: 1 })
  })

  it('Medium is caught by the gate', () => {
    const { game } = computerStroke(
      position({ hole: 3, frame: 240 }),
      'medium',
      seededRng(7),
    )
    expect(game.hole).toBe(3)
    expect(game.ball.y).toBeGreaterThan(50)
  })

  it('Hard times the gate', () => {
    const { game } = computerStroke(
      position({ hole: 3, frame: 240 }),
      'hard',
      seededRng(7),
    )
    // Through the gap: either holed or resting beyond the wall.
    expect(game.hole === 4 || game.ball.y < 50).toBe(true)
  })

  it('Hard is strong but beatable: it sometimes drops a stroke', () => {
    const game = playRound(['hard'], [2], 5)
    expect(game.scores[0][0]).toBeGreaterThan(HOLES[2].par)
  })

  it('makes the same shots from the same seed', () => {
    for (const level of LEVELS) {
      const a = chooseShot(position({ hole: 3 }), level, 90, seededRng(3))
      const b = chooseShot(position({ hole: 3 }), level, 90, seededRng(3))
      expect(a).toEqual(b)
    }
  })

  it("bounds Hard's search and spreads it over slices", () => {
    const plan = planShot(position({ hole: 3 }), 'hard', 90, seededRng(1))
    let slices = 0
    let r = plan.next()
    while (!r.done) {
      slices += 1
      r = plan.next()
    }
    // About three hundred tries, a dozen at a time.
    expect(HARD_LINES * HARD_STRENGTHS).toBeLessThanOrEqual(300)
    expect(slices).toBeGreaterThan(10)
    expect(slices).toBeLessThanOrEqual(30)
  })

  it(
    'only ever plans a strength within range',
    () => {
      for (const level of LEVELS) {
        for (let seed = 0; seed < 20; seed++) {
          const shot = chooseShot(
            position({ hole: 4 }),
            level,
            90,
            seededRng(seed),
          )
          expect(shot.power).toBeGreaterThanOrEqual(0)
          expect(shot.power).toBeLessThanOrEqual(1)
        }
      }
    },
    SLOW_MS,
  )
})

describe('whole rounds between computer players', () => {
  it.each(LEVELS)(
    '%s finishes the full course with legal scores',
    (level) => {
      const game = playRound([level], holesFor('full'), 11)
      for (const score of game.scores[0]) {
        expect(score).not.toBeNull()
        expect(score).toBeGreaterThanOrEqual(1)
        expect(score).toBeLessThanOrEqual(PICKUP_SCORE)
      }
    },
    SLOW_MS,
  )

  it(
    'ends legally with every level at the table at once',
    () => {
      for (const seed of [1, 2]) {
        const game = playRound(LEVELS, holesFor('quick'), seed)
        for (const row of game.scores) {
          expect(row.every((s) => s !== null && s >= 1 && s <= 7)).toBe(true)
        }
      }
    },
    SLOW_MS,
  )

  it(
    'ranks the levels in order over a few rounds',
    () => {
      const total = (level: Difficulty) =>
        [1, 2, 3]
          .map((seed) => playRound([level], holesFor('full'), seed))
          .reduce((sum, g) => sum + totalOf(g, 0), 0)
      const veryEasy = total('very-easy')
      const medium = total('medium')
      const hard = total('hard')
      expect(veryEasy).toBeGreaterThan(medium)
      expect(medium).toBeGreaterThanOrEqual(hard)
      // Hard averages close to par, but not a hole in one everywhere.
      expect(hard).toBeGreaterThan(3 * holesFor('full').length)
      expect(hard / 3).toBeLessThan(parOf(holesFor('full')) + MAX_STROKES)
    },
    SLOW_MS,
  )
})
