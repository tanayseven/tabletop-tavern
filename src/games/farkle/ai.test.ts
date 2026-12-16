import { describe, expect, it } from 'vitest'
import type { Difficulty, Rng } from '../shared/difficulty'
import { decide, mediumKeep, playStep, rollOdds } from './ai'
import {
  bank,
  choose,
  gameOf,
  hasScore,
  newGame,
  outcome,
  rollDie,
  scoreSet,
  type Face,
  type Game,
} from './game'

const LEVELS: Difficulty[] = ['very-easy', 'easy', 'medium', 'hard']

/**
 * The longest any play-out may run, in computer actions. A real game is a few
 * hundred at most; this only exists so a rule that could leave a game stuck
 * fails the test instead of hanging it.
 */
const MAX_ACTIONS = 20_000

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function keptFaces(game: Game, keep: readonly number[]): Face[] {
  return keep.map((i) => game.dice[i].face as Face).sort()
}

/** Plays a whole game between two levels; seat 0 plays `first`. */
function playOut(first: Difficulty, second: Difficulty, rng: Rng): Game {
  let game = newGame()
  for (let n = 0; n < MAX_ACTIONS && game.phase !== 'over'; n++) {
    const level = game.turn === 0 ? first : second
    const next = playStep(game, level, rng)
    // Every computer action has to change something, or the game is stuck.
    expect(next).not.toBe(game)
    game = next
  }
  return game
}

describe('every level', () => {
  it.each(LEVELS)(
    '%s only ever keeps a scoring set from the latest roll',
    (level) => {
      const rng = seeded(7)
      for (let n = 0; n < 200; n++) {
        const faces = Array.from({ length: 6 }, () => rollDie(rng))
        if (!hasScore(faces)) continue // a farkle never reaches `decide`
        const game = gameOf({ faces })
        const decision = decide(game, level, rng)
        expect(scoreSet(keptFaces(game, decision.keep))).not.toBeNull()
      }
    },
  )

  it.each(LEVELS.filter((l) => l !== 'very-easy'))(
    '%s banks straight away when that reaches 10,000',
    (level) => {
      const game = gameOf({ faces: [1, 2, 3, 4, 6, 6], scores: [9_950, 0] })
      expect(decide(game, level).action).toBe('bank')
    },
  )
})

describe('very easy', () => {
  it('plays its turns on its own, setting aside only scoring sets', () => {
    let game = newGame()
    const rng = seeded(3)
    for (let n = 0; n < 50 && game.phase !== 'over'; n++) {
      if (game.phase === 'choose') {
        const decision = decide(game, 'very-easy', rng)
        expect(scoreSet(keptFaces(game, decision.keep))).not.toBeNull()
      }
      game = playStep(game, 'very-easy', rng)
    }
  })

  it('banks or rolls on a coin flip', () => {
    const game = gameOf({ faces: [1, 2, 3, 4, 6, 6] })
    expect(decide(game, 'very-easy', () => 0).action).toBe('bank')
    expect(decide(game, 'very-easy', () => 0.99).action).toBe('roll')
  })
})

describe('easy', () => {
  it('keeps every scoring die and rolls on below 300', () => {
    const game = gameOf({ faces: [1, 5, 2, 3, 6, 6] })
    const decision = decide(game, 'easy')
    expect(keptFaces(game, decision.keep)).toEqual([1, 5])
    expect(decision.action).toBe('roll')
  })

  it('banks as soon as its turn total is 300 or more', () => {
    // 50 + 200 is short, with three dice left to roll.
    const short = gameOf({ aside: [5], faces: [1, 1, 2, 3, 4], turnTotal: 50 })
    expect(decide(short, 'easy').action).toBe('roll')

    // 100 + 200 is enough, with the same three dice left.
    const enough = gameOf({
      aside: [1],
      faces: [1, 1, 2, 3, 4],
      turnTotal: 100,
    })
    const decision = decide(enough, 'easy')
    expect(keptFaces(enough, decision.keep)).toEqual([1, 1])
    expect(decision.action).toBe('bank')
  })

  it('banks when fewer than three dice would be left', () => {
    const game = gameOf({ aside: [1, 5, 5], faces: [5, 2, 3], turnTotal: 200 })
    expect(decide(game, 'easy').action).toBe('bank')
  })
})

describe('medium', () => {
  it('leaves a lone 5 behind to roll more dice', () => {
    const game = gameOf({ faces: [1, 5, 2, 3, 6, 6] })
    const decision = decide(game, 'medium')
    expect(keptFaces(game, decision.keep)).toEqual([1])
    expect(decision.action).toBe('roll')
  })

  it('keeps 5s that are part of a triple or a six-dice combination', () => {
    const triple = gameOf({ faces: [5, 5, 5, 1, 2, 3] })
    expect(keptFaces(triple, mediumKeep(triple))).toEqual([1, 5, 5, 5])
    const pairs = gameOf({ faces: [5, 5, 2, 2, 3, 3] })
    expect(mediumKeep(pairs)).toHaveLength(6)
  })

  it('keeps a lone 5 when it is the only scoring die', () => {
    const game = gameOf({ faces: [5, 2, 3, 4, 6, 6] })
    expect(keptFaces(game, mediumKeep(game))).toEqual([5])
  })

  it('banks by how many dice it would roll next', () => {
    // 400 with three dice left: banks.
    const three = gameOf({ aside: [5, 5], faces: [1, 2, 3, 4], turnTotal: 300 })
    expect(decide(three, 'medium').action).toBe('bank')
    // Never with six: hot dice always roll on.
    const hot = gameOf({ aside: [1, 1, 1], faces: [5, 5, 5], turnTotal: 1000 })
    expect(decide(hot, 'medium').action).toBe('roll')
  })

  it('keeps rolling on its final turn until it has passed the leader', () => {
    const behind = gameOf({
      aside: [5],
      faces: [1, 2, 3, 3, 6],
      turnTotal: 1_850,
      scores: [10_000, 8_000],
      turn: 1,
      leader: 0,
    })
    // 1,850 + 100 leaves it at 9,950: still behind.
    expect(decide(behind, 'medium').action).toBe('roll')

    const ahead = { ...behind, turnTotal: 2_000 }
    expect(decide(ahead, 'medium').action).toBe('bank')
  })
})

describe('medium finishing', () => {
  it('keeps the lone 5 too when that banks it to 10,000', () => {
    const game = gameOf({ faces: [1, 5, 2, 3, 6, 6], scores: [9_850, 0] })
    const decision = decide(game, 'medium')
    expect(keptFaces(game, decision.keep)).toEqual([1, 5])
    expect(decision.action).toBe('bank')
  })

  it('keeps the lone 5 too when that passes the leader on its final turn', () => {
    const game = gameOf({
      faces: [1, 5, 2, 3, 6, 6],
      turnTotal: 50,
      scores: [10_000, 9_850],
      turn: 1,
      leader: 0,
    })
    const decision = decide(game, 'medium')
    expect(keptFaces(game, decision.keep)).toEqual([1, 5])
    expect(decision.action).toBe('bank')
  })
})

describe('hard', () => {
  it('works out the odds of rolling each number of dice', () => {
    const odds = rollOdds()
    expect(odds[1].farkle).toBeCloseTo(4 / 6)
    expect(odds[2].farkle).toBeCloseTo(16 / 36)
    expect(odds[6].farkle).toBeCloseTo(0.0231, 3)
    expect(odds[1].gain).toBeCloseTo(75)
  })

  it('keeps only the 1 from a weak roll and rolls on', () => {
    const game = gameOf({ faces: [1, 5, 2, 3, 6, 6] })
    const decision = decide(game, 'hard')
    expect(keptFaces(game, decision.keep)).toEqual([1])
    expect(decision.action).toBe('roll')
  })

  it('banks a big total with few dice left', () => {
    const game = gameOf({
      aside: [1, 1, 1],
      faces: [5, 2, 3],
      turnTotal: 1_000,
    })
    expect(decide(game, 'hard').action).toBe('bank')
  })

  it('keeps rolling on its final turn until it is ahead', () => {
    const behind = gameOf({
      aside: [1, 1, 1, 5],
      faces: [5, 2],
      turnTotal: 1_050,
      scores: [10_500, 9_000],
      turn: 1,
      leader: 0,
    })
    // 1,100 with one die left is short of the 1,500 it needs.
    expect(decide(behind, 'hard').action).toBe('roll')

    const ahead = { ...behind, scores: [10_000, 9_000] as const }
    expect(decide(ahead, 'hard').action).toBe('bank')
  })
})

describe('play-outs', () => {
  it.each(LEVELS.flatMap((a) => LEVELS.map((b) => [a, b] as const)))(
    '%s against %s always finishes legally',
    (first, second) => {
      for (let seed = 1; seed <= 15; seed++) {
        const game = playOut(first, second, seeded(seed * 97 + 13))
        expect(game.phase).toBe('over')
        expect(outcome(game).kind).not.toBe('in-progress')
        // Somebody banked to the target to trigger the final turn.
        expect(Math.max(...game.scores)).toBeGreaterThanOrEqual(10_000)
        // Scores only ever move in 50s.
        for (const score of game.scores) expect(score % 50).toBe(0)
      }
    },
  )

  it('Hard beats Very Easy in a clear majority of games', () => {
    let hardWins = 0
    const games = 200
    for (let seed = 1; seed <= games; seed++) {
      // Alternate seats, so rolling first or last favours neither side.
      const hardFirst = seed % 2 === 0
      const game = hardFirst
        ? playOut('hard', 'very-easy', seeded(seed))
        : playOut('very-easy', 'hard', seeded(seed))
      const result = outcome(game)
      if (result.kind === 'won' && result.winner === (hardFirst ? 0 : 1)) {
        hardWins += 1
      }
    }
    expect(hardWins / games).toBeGreaterThan(0.9)
  })

  it('playStep chooses and then rolls or banks in one go', () => {
    const game = gameOf({ faces: [1, 1, 1, 2, 3, 4] })
    const decided = decide(game, 'easy')
    expect(decided.action).toBe('bank')
    expect(playStep(game, 'easy')).toEqual(bank(choose(game, decided.keep)))
  })
})
