import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { choosePlay, DIFFICULTIES, evaluate, ROLLS } from './ai'
import {
  BAR,
  CHECKERS,
  diceFor,
  gameAt,
  newGame,
  OFF,
  openingRoll,
  playSteps,
  positionOf,
  rollDice,
  rollDie,
  START_LAYOUT,
  startPosition,
  type Game,
  type Layout,
  type Position,
  type Side,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/** The deterministic rng the rest of the suite uses: always the first option. */
const firstChoice: Rng = () => 0

/** Hard plays many searches in a full game; give the play-outs room. */
const PLAYOUT_TIMEOUT_MS = 60_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** A play written as the doc writes it, in the mover's own numbering. */
function notation(
  position: Position,
  side: Side,
  dice: number[],
  level: Difficulty,
  rng: Rng = firstChoice,
) {
  const play = choosePlay(position, side, dice, level, rng)
  return play?.steps
    .map((s) => `${s.from}/${s.to === OFF ? 'off' : s.to}${s.hit ? '*' : ''}`)
    .join(' ')
}

function checkerCount(position: Position, side: Side): number {
  return position[side].reduce((a, b) => a + b, 0)
}

/**
 * Plays a whole game between two levels, checking after every turn that it
 * really ended -- the computer's play was legal and used the dice in full --
 * and that no checker was lost or invented along the way.
 */
function playOut(light: Difficulty, dark: Difficulty, rng: Rng): Game {
  const levels: Record<Side, Difficulty> = { light, dark }
  let game = newGame()
  while (game.phase === 'opening') {
    game = openingRoll(game, rollDie(rng), rollDie(rng))
  }
  for (let turns = 0; turns < 2000 && game.phase !== 'over'; turns++) {
    if (game.phase === 'roll') {
      game = rollDice(game, [rollDie(rng), rollDie(rng)])
      continue
    }
    const side = game.turn!
    const play = choosePlay(game.position, side, game.dice, levels[side], rng)
    expect(play).not.toBeNull()
    const after = playSteps(game, play!.steps)
    // Every step was accepted, so the turn is over.
    expect(after.phase === 'over' || after.turn !== side).toBe(true)
    expect(after.position).toEqual(play!.position)
    expect(checkerCount(after.position, 'light')).toBe(CHECKERS)
    expect(checkerCount(after.position, 'dark')).toBe(CHECKERS)
    game = after
  }
  return game
}

describe('DIFFICULTIES', () => {
  it('lists the four shared levels in order', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })

  it('never promises an unbeatable computer', () => {
    for (const level of DIFFICULTIES) {
      expect(level.blurb).not.toMatch(/perfect|unbeatable|never loses/i)
    }
  })
})

describe('ROLLS', () => {
  it('covers all 36 throws as 21 distinct rolls', () => {
    expect(ROLLS).toHaveLength(21)
    expect(ROLLS.reduce((sum, [, , weight]) => sum + weight, 0)).toBe(36)
  })
})

describe('choosePlay', () => {
  it('returns null at every level when nothing can move', () => {
    const closed: Layout = { 6: 2, 5: 2, 4: 2, 3: 2, 2: 2, 1: 2, 8: 3 }
    const position = positionOf(closed, { 25: 1, 13: 5, 8: 5, 6: 4 })
    for (const level of LEVELS) {
      expect(choosePlay(position, 'dark', diceFor([6, 3]), level)).toBeNull()
    }
  })

  it('Very Easy picks among legal plays at random', () => {
    const seen = new Set<string>()
    const rng = seeded(1)
    for (let i = 0; i < 20; i++) {
      seen.add(
        notation(startPosition(), 'dark', diceFor([6, 5]), 'very-easy', rng)!,
      )
    }
    expect(seen.size).toBeGreaterThan(1)
  })

  it('Easy always hits when it can, twice if it can', () => {
    const position = positionOf(
      { 24: 2, 13: 4, 11: 1, 8: 3, 6: 4, 5: 1 },
      START_LAYOUT,
    )
    // Dark's own 24/20*/14* is the doc's 1/5* 5/11* on Light's numbering.
    for (let seed = 1; seed <= 10; seed++) {
      const play = choosePlay(
        position,
        'dark',
        diceFor([6, 4]),
        'easy',
        seeded(seed),
      )!
      expect(play.hits).toBe(2)
      expect(play.position.light[BAR]).toBe(2)
    }
    expect(notation(position, 'dark', diceFor([6, 4]), 'easy')).toBe(
      '24/20* 20/14*',
    )
  })

  it('Easy bears off as many as it can when there is nothing to hit', () => {
    const position = positionOf({ 13: 5, 8: 5, 6: 5 }, { 6: 2, 5: 2, 1: 3 })
    const play = choosePlay(position, 'dark', diceFor([6, 5]), 'easy')!
    expect(play.position.dark[OFF]).toBe(10)
  })

  it('Medium makes a point rather than leaving a blot', () => {
    expect(notation(startPosition(), 'dark', diceFor([3, 1]), 'medium')).toBe(
      '8/5 6/5',
    )
  })

  it('Hard answers a double from the start promptly', () => {
    const started = performance.now()
    const play = choosePlay(startPosition(), 'dark', diceFor([5, 5]), 'hard')
    expect(play?.steps).toHaveLength(4)
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('is deterministic given the rng', () => {
    for (const level of LEVELS) {
      const a = notation(
        startPosition(),
        'light',
        diceFor([4, 2]),
        level,
        seeded(7),
      )
      const b = notation(
        startPosition(),
        'light',
        diceFor([4, 2]),
        level,
        seeded(7),
      )
      expect(a).toBe(b)
    }
  })

  it('plays the dice in full at every level', () => {
    const game = gameAt(startPosition(), 'light', [6, 4])
    for (const level of LEVELS) {
      const play = choosePlay(game.position, 'light', game.dice, level)!
      expect(play.steps).toHaveLength(2)
    }
  })
})

describe('evaluate', () => {
  it('scores a won game by how decisively it was won', () => {
    const gammon = positionOf({}, { 6: 15 })
    const single = positionOf({}, { 6: 14 })
    expect(evaluate(gammon, 'light')).toBeGreaterThan(evaluate(single, 'light'))
    expect(evaluate(single, 'dark')).toBeLessThan(0)
  })

  it('prefers being ahead in a pure race', () => {
    const ahead = positionOf({ 3: 15 }, { 6: 15 })
    const behind = positionOf({ 6: 15 }, { 3: 15 })
    expect(evaluate(ahead, 'light')).toBeGreaterThan(evaluate(behind, 'light'))
  })
})

describe('games between levels', () => {
  const pairs: [Difficulty, Difficulty][] = [
    ['very-easy', 'very-easy'],
    ['very-easy', 'easy'],
    ['easy', 'medium'],
    ['medium', 'hard'],
    ['hard', 'very-easy'],
  ]

  it.each(pairs)(
    '%s against %s always ends legally with a winner',
    (light, dark) => {
      for (let seed = 1; seed <= 2; seed++) {
        const game = playOut(light, dark, seeded(seed))
        expect(game.phase).toBe('over')
        expect(game.result).not.toBeNull()
        const { winner, points } = game.result!
        expect(game.position[winner][OFF]).toBe(CHECKERS)
        expect([1, 2, 3]).toContain(points)
      }
    },
    PLAYOUT_TIMEOUT_MS,
  )

  it(
    'Medium beats Very Easy over a run of games',
    () => {
      let medium = 0
      let veryEasy = 0
      for (let seed = 1; seed <= 10; seed++) {
        const game = playOut('medium', 'very-easy', seeded(100 + seed))
        if (game.result!.winner === 'light') medium += game.result!.points
        else veryEasy += game.result!.points
      }
      expect(medium).toBeGreaterThan(veryEasy)
    },
    PLAYOUT_TIMEOUT_MS,
  )
})
