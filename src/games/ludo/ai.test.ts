import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import {
  chooseToken,
  describeMoves,
  hardScore,
  type LudoDifficulty,
} from './ai'
import {
  gameOf,
  HOME,
  move,
  movableTokens,
  newGame,
  phaseOf,
  roll,
  rollDie,
  SEATS_FOR,
  YARD,
  type Game,
  type PlayerCount,
  type Seat,
} from './game'

const Y = YARD
const LEVELS: LudoDifficulty[] = ['easy', 'medium', 'hard']

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/**
 * Plays a whole game of computer seats. Every choice is checked for legality
 * as it is made, and the step cap turns a game that could never end into a
 * failure rather than a hang.
 */
function playOut(
  players: PlayerCount,
  levels: Partial<Record<Seat, LudoDifficulty>>,
  rng: Rng,
): { winner: Seat; game: Game } {
  let game = newGame(
    SEATS_FOR[players],
    SEATS_FOR[players][Math.floor(rng() * players)],
  )
  for (let steps = 0; steps < 20_000; steps++) {
    if (phaseOf(game) === 'over') return { winner: game.winner!, game }
    if (phaseOf(game) === 'roll') {
      game = roll(game, rollDie(rng))
      continue
    }
    const level = levels[game.turn] ?? 'easy'
    const token = chooseToken(game, level, rng)
    expect(movableTokens(game)).toContain(token)
    const next = move(game, token)
    expect(next).not.toBe(game)
    game = next
  }
  throw new Error('The game never ended')
}

describe('describeMoves', () => {
  it('lists only the moves the roll allows', () => {
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [5, Y, 53, HOME] } }),
      4,
    )
    expect(describeMoves(game).map((m) => m.token)).toEqual([0])
  })

  it('counts danger after the move without the token it captures', () => {
    // Ruby 11 lands on Amber 40 (square 14) and captures it; Amber's other
    // token sits on square 10, four behind, and still threatens.
    const game = roll(
      gameOf({
        active: [0, 2],
        tokens: { 0: [11, Y, Y, Y], 2: [40, 36, Y, Y] },
      }),
      3,
    )
    const [m] = describeMoves(game)
    expect(m.capturedProgress).toEqual([40])
    expect(m.dangerAfter).toBe(1)
  })
})

describe('every level', () => {
  it.each(LEVELS)('%s only ever picks a movable token', (level) => {
    const rng = seeded(7)
    for (let i = 0; i < 200; i++) {
      const tokens = [0, 1, 2, 3].map(() => Math.floor(rng() * 58) - 1)
      const value = rollDie(rng)
      const game = roll(
        gameOf({ active: [0, 2], tokens: { 0: tokens, 2: [20, 30, Y, Y] } }),
        value,
      )
      if (phaseOf(game) !== 'move') continue
      expect(movableTokens(game)).toContain(chooseToken(game, level, rng))
    }
  })
})

describe('easy', () => {
  it('can pick any movable token', () => {
    const game = roll(newGame([0, 2]), 6)
    expect(chooseToken(game, 'easy', () => 0)).toBe(0)
    expect(chooseToken(game, 'easy', () => 0.99)).toBe(3)
  })
})

describe('medium', () => {
  it('takes a capture when one is offered', () => {
    // Amber 10 + 2 = square 38, where Ruby 38 sits; A2 could move instead.
    const game = roll(
      gameOf({
        active: [0, 2],
        turn: 2,
        tokens: { 0: [38, Y, Y, Y], 2: [10, 2, Y, Y] },
      }),
      2,
    )
    expect(chooseToken(game, 'medium')).toBe(0)
  })

  it('prefers landing safe when there is no capture', () => {
    // Token 1 (square 4) + 4 lands on the star at 8; token 0 is further along.
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [20, 4, Y, Y] } }),
      4,
    )
    expect(chooseToken(game, 'medium')).toBe(1)
  })

  it('counts reaching the home column or home as safe', () => {
    // Token 1 (progress 48) + 4 turns into the home column; token 0 is
    // further along the track but would stop on an ordinary square.
    const intoColumn = roll(
      gameOf({ active: [0, 2], tokens: { 0: [49, 48, Y, Y] } }),
      4,
    )
    // 49 + 4 = 53 is also in the column, so both are safe: furthest wins.
    expect(chooseToken(intoColumn, 'medium')).toBe(0)

    const onlyOneSafe = roll(
      gameOf({ active: [0, 2], tokens: { 0: [30, 47, Y, Y] } }),
      4,
    )
    expect(chooseToken(onlyOneSafe, 'medium')).toBe(1)

    const home = roll(
      gameOf({ active: [0, 2], tokens: { 0: [40, 53, Y, Y] } }),
      3,
    )
    expect(chooseToken(home, 'medium')).toBe(1)
  })

  it('prefers a capture to safety', () => {
    // Token 0 (square 4) + 4 reaches the star at 8; token 1 (square 10) + 4
    // lands on Amber's token on square 14.
    const game = roll(
      gameOf({
        active: [0, 2],
        tokens: { 0: [4, 10, Y, Y], 2: [40, Y, Y, Y] },
      }),
      4,
    )
    expect(chooseToken(game, 'medium')).toBe(1)
  })

  it('otherwise moves the token furthest along', () => {
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [10, 30, Y, Y] } }),
      1,
    )
    expect(chooseToken(game, 'medium')).toBe(1)
  })
})

describe('hard', () => {
  it('takes a capture when one is offered', () => {
    const game = roll(
      gameOf({
        active: [0, 2],
        turn: 2,
        tokens: { 0: [38, Y, Y, Y], 2: [10, 2, Y, Y] },
      }),
      2,
    )
    expect(chooseToken(game, 'hard')).toBe(0)
  })

  it('moves a threatened token out of reach', () => {
    // Ruby 33 sits three behind A1 (square 36). Rolling 4 takes A1 to seven
    // ahead, out of reach of one roll; A2 is in no danger either way.
    const game = roll(
      gameOf({
        active: [0, 2],
        turn: 2,
        tokens: { 0: [33, Y, Y, Y], 2: [10, 2, Y, Y] },
      }),
      4,
    )
    expect(chooseToken(game, 'hard')).toBe(0)
  })

  it('avoids parking a well-travelled token within reach', () => {
    // Moving token 0 (square 30) by 2 stops one ahead of Amber on square 31;
    // token 1 is far from anyone.
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [30, 2, Y, Y], 2: [5, Y, Y, Y] } }),
      2,
    )
    const moves = describeMoves(game)
    expect(moves[0].dangerAfter).toBe(1)
    expect(chooseToken(game, 'hard')).toBe(1)
  })

  it('values getting a token home', () => {
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [10, 53, Y, Y] } }),
      3,
    )
    expect(chooseToken(game, 'hard')).toBe(1)
    expect(hardScore(describeMoves(game)[1])).toBeGreaterThan(
      hardScore(describeMoves(game)[0]),
    )
  })

  it('gives the same move for the same position and roll', () => {
    const rng = seeded(11)
    for (let i = 0; i < 100; i++) {
      const tokens = [0, 1, 2, 3].map(() => Math.floor(rng() * 52) - 1)
      const game = roll(
        gameOf({ active: [0, 2], tokens: { 0: tokens, 2: [15, 25, 40, Y] } }),
        rollDie(rng),
      )
      if (phaseOf(game) !== 'move') continue
      const first = chooseToken(game, 'hard', seeded(1))
      expect(chooseToken(game, 'hard', seeded(99))).toBe(first)
    }
  })
})

describe('computer-only games', () => {
  it('always finish with a winner, at every mix of levels and seat counts', () => {
    const rng = seeded(2024)
    for (let i = 0; i < 300; i++) {
      const players = ([2, 3, 4] as const)[i % 3]
      const levels: Partial<Record<Seat, LudoDifficulty>> = {}
      for (const seat of SEATS_FOR[players]) {
        levels[seat] = LEVELS[Math.floor(rng() * LEVELS.length)]
      }
      const { winner, game } = playOut(players, levels, rng)
      expect(SEATS_FOR[players]).toContain(winner)
      expect(game.tokens[winner].every((p) => p === HOME)).toBe(true)
    }
  })

  it('lets Hard beat Easy in a clear majority of two-player games', () => {
    const rng = seeded(42)
    const games = 300
    let hardWins = 0
    for (let i = 0; i < games; i++) {
      // Alternate the corners, so neither level always has the same seat.
      const hard: Seat = i % 2 === 0 ? 0 : 2
      const easy: Seat = hard === 0 ? 2 : 0
      const { winner } = playOut(2, { [hard]: 'hard', [easy]: 'easy' }, rng)
      if (winner === hard) hardWins++
    }
    expect(hardWins / games).toBeGreaterThan(0.6)
  })
})
