import { describe, expect, it } from 'vitest'
import { chooseDie, expectedNext, type Level } from './ai'
import { choose, newGame, roll, rollDice, type Game, type Rules } from './game'
import { FINISH, NAMED_LAYOUTS, randomLayout, type Layout } from './layouts'
import { seededRng } from '../shared/random'

function rules(changes: Partial<Rules> = {}): Rules {
  return {
    layout: NAMED_LAYOUTS.classic,
    overshoot: 'bounce',
    sixAgain: false,
    sendBack: false,
    playOn: false,
    chooseDie: true,
    ...changes,
  }
}

const LEVELS: Level[] = ['easy', 'medium', 'hard']

/** Deterministic RNG: `() => 0` makes Easy take the first die. */
const firstChoice = () => 0

describe('chooseDie', () => {
  it('only ever picks one of the two dice, at every level', () => {
    const rng = seededRng(9)
    for (const level of LEVELS) {
      for (let from = 0; from < FINISH; from++) {
        for (let a = 1; a <= 6; a++) {
          for (let b = 1; b <= 6; b++) {
            expect([0, 1]).toContain(
              chooseDie(rules(), from, [a, b], level, rng),
            )
          }
        }
      }
    }
  })

  it('picks either die at random on Easy', () => {
    const picks = new Set<number>()
    const rng = seededRng(3)
    for (let k = 0; k < 50; k++) {
      picks.add(chooseDie(rules(), 10, [2, 5], 'easy', rng))
    }
    expect(picks).toEqual(new Set([0, 1]))
    expect(chooseDie(rules(), 10, [2, 5], 'easy', firstChoice)).toBe(0)
    expect(chooseDie(rules(), 10, [2, 5], 'easy', () => 0.9)).toBe(1)
  })

  it('takes a die that finishes the game at Medium and Hard', () => {
    // From 97 the 3 wins; the 6 would bounce back to 97.
    for (const level of ['medium', 'hard'] as const) {
      expect(chooseDie(rules(), 97, [6, 3], level)).toBe(1)
    }
  })

  describe('Medium', () => {
    it('takes a ladder over a snake', () => {
      // From 26: a 2 lands on the ladder at 28, a 6 on the snake at 32.
      expect(chooseDie(rules(), 26, [6, 2], 'medium')).toBe(1)
    })

    it('takes the higher ladder when both dice reach one', () => {
      // From 3: a 1 climbs 4 to 25, a 6 climbs 9 to 31.
      expect(chooseDie(rules(), 3, [1, 6], 'medium')).toBe(1)
    })

    it("avoids a snake's head when the other die is safe", () => {
      // From 26: a 6 hits the snake at 32, a 3 lands safely on 29.
      expect(chooseDie(rules(), 26, [6, 3], 'medium')).toBe(1)
    })

    it('moves the further die with no ladder or snake in reach', () => {
      expect(chooseDie(rules(), 10, [2, 5], 'medium')).toBe(1)
      expect(chooseDie(rules(), 10, [5, 2], 'medium')).toBe(0)
    })
  })

  describe('Hard', () => {
    // One ladder at 8, from 4 with a 3 and a 5. The 5 goes further, to 9 --
    // past the ladder. The 3 stops on 7, one short of it, where any 1 next
    // turn climbs to 90.
    const oneLadder: Layout = { ladders: [{ from: 8, to: 90 }], snakes: [] }

    it('takes a shorter move that puts a ladder within reach next turn', () => {
      const r = rules({ layout: oneLadder })
      expect(chooseDie(r, 4, [3, 5], 'hard')).toBe(0)
      // Medium, which only looks at this turn, goes further.
      expect(chooseDie(r, 4, [3, 5], 'medium')).toBe(1)
    })

    it('rates the square before the ladder above the one after it', () => {
      expect(expectedNext(oneLadder, 'bounce', 7)).toBeGreaterThan(
        expectedNext(oneLadder, 'bounce', 9),
      )
    })

    it('always picks the same die in the same position', () => {
      for (let from = 0; from < FINISH; from += 7) {
        const first = chooseDie(rules(), from, [2, 5], 'hard', Math.random)
        for (let k = 0; k < 5; k++) {
          expect(chooseDie(rules(), from, [2, 5], 'hard', Math.random)).toBe(
            first,
          )
        }
      }
    })
  })
})

/**
 * Plays a whole game between computer seats, with a seeded RNG for both the
 * dice and Easy's coin flips, and returns it once over. Bounded, so a rule bug
 * that stops a game ending fails rather than hangs.
 */
function playOut(r: Rules, levels: Level[], seed: number): Game {
  const rng = seededRng(seed)
  let game = newGame(levels.length)
  for (let rolls = 0; rolls < 20_000 && !game.over; rolls++) {
    const before = game
    game = roll(game, r, rollDice(r, rng))
    expect(game).not.toBe(before)
    if (game.pending) {
      const level = levels[game.turn]
      const from = game.positions[game.turn]
      game = choose(game, r, chooseDie(r, from, game.pending, level, rng))
    }
    for (const square of game.positions) {
      expect(square).toBeGreaterThanOrEqual(0)
      expect(square).toBeLessThanOrEqual(FINISH)
    }
  }
  return game
}

describe('games between difficulties', () => {
  const tables: Level[][] = [
    ['easy', 'medium'],
    ['medium', 'hard'],
    ['hard', 'easy'],
    ['easy', 'medium', 'hard'],
    ['hard', 'hard', 'medium', 'easy'],
  ]

  const variants: [string, Partial<Rules>][] = [
    ['plain', {}],
    ['stay put', { overshoot: 'stay' }],
    ['six again', { sixAgain: true }],
    ['send back', { sendBack: true }],
    ['play on', { playOn: true }],
    [
      'everything on',
      { sixAgain: true, sendBack: true, playOn: true, overshoot: 'stay' },
    ],
  ]

  it.each(variants)('always end legally: %s', (_, changes) => {
    for (const [k, levels] of tables.entries()) {
      for (const layout of [
        NAMED_LAYOUTS.classic,
        NAMED_LAYOUTS.long,
        NAMED_LAYOUTS.pit,
        randomLayout(k + 1),
      ]) {
        const r = rules({ ...changes, layout })
        const game = playOut(r, levels, 100 + k)
        expect(game.over).toBe(true)

        const finishers = game.positions.filter((p) => p === FINISH).length
        if (r.playOn) {
          // Every place decided, each seat exactly once; all but the last
          // got there by reaching 100.
          expect([...game.places].sort()).toEqual(levels.map((_, s) => s))
          expect(finishers).toBe(levels.length - 1)
        } else {
          expect(game.places).toHaveLength(1)
          expect(finishers).toBe(1)
        }
        expect(game.positions[game.places[0]]).toBe(FINISH)
      }
    }
  })
})
