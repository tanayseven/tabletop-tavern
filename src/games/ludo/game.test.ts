import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import {
  canMove,
  gameOf,
  HOME,
  homeCount,
  isSafeSquare,
  legalTokens,
  MAX_OPENING_ROUNDS,
  move,
  movableTokens,
  newGame,
  openingRoll,
  phaseOf,
  roll,
  rollDie,
  START_SQUARES,
  STAR_SQUARES,
  threats,
  trackSquare,
  victims,
  YARD,
  type Game,
} from './game'

const Y = YARD

/** An rng that makes `rollDie` produce exactly these faces, in order. */
function faces(...values: number[]): Rng {
  let i = 0
  return () => (values[i++ % values.length] - 1) / 6 + 0.01
}

/** Rolls `value` and then moves `token`, asserting both were legal. */
function rollAndMove(game: Game, value: number, token: number): Game {
  const rolled = roll(game, value)
  expect(phaseOf(rolled)).toBe('move')
  const moved = move(rolled, token)
  expect(moved).not.toBe(rolled)
  return moved
}

describe('the track', () => {
  it('puts each start square thirteen squares after the last', () => {
    expect(START_SQUARES).toEqual([0, 13, 26, 39])
  })

  it('puts a star eight squares after every start square', () => {
    expect(STAR_SQUARES).toEqual([8, 21, 34, 47])
  })

  it('has exactly eight safe squares', () => {
    const safe = Array.from({ length: 52 }, (_, i) => i).filter(isSafeSquare)
    expect(safe).toEqual([0, 8, 13, 21, 26, 34, 39, 47])
  })

  it('maps progress to a shared square from each seat’s own start', () => {
    expect(trackSquare(0, 0)).toBe(0)
    expect(trackSquare(2, 0)).toBe(26)
    expect(trackSquare(3, 20)).toBe(7) // wraps past square 51
    expect(trackSquare(0, YARD)).toBeNull()
    expect(trackSquare(0, 51)).toBeNull()
  })
})

describe('leaving the yard', () => {
  it('needs a 6 and nothing else', () => {
    for (const value of [1, 2, 3, 4, 5])
      expect(canMove(YARD, value)).toBe(false)
    expect(canMove(YARD, 6)).toBe(true)
  })

  it('passes the turn when everything is in the yard and the roll is not a 6', () => {
    const game = roll(newGame([0, 2]), 3)
    expect(game.turn).toBe(2)
    expect(game.last).toEqual({ kind: 'stuck', seat: 0, roll: 3 })
  })

  it('puts a token on its own start square on a 6', () => {
    const game = rollAndMove(newGame([0, 2], 2), 6, 1)
    expect(game.tokens[2]).toEqual([Y, 0, Y, Y])
    expect(trackSquare(2, game.tokens[2][1])).toBe(START_SQUARES[2])
  })

  it('offers every yard token on a 6', () => {
    expect(movableTokens(roll(newGame([0, 2]), 6))).toEqual([0, 1, 2, 3])
  })
})

describe('sixes and extra rolls', () => {
  it('lets the same player roll again after moving on a 6', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [5, Y, Y, Y] } }),
      6,
      0,
    )
    expect(game.turn).toBe(0)
    expect(phaseOf(game)).toBe('roll')
    expect(game.tokens[0][0]).toBe(11)
  })

  it('passes the turn after any other roll', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [5, Y, Y, Y] } }),
      4,
      0,
    )
    expect(game.turn).toBe(2)
  })

  it('does not play a third 6, and keeps the first two moves', () => {
    let game = gameOf({ active: [0, 2], tokens: { 0: [2, Y, Y, Y] } })
    game = rollAndMove(game, 6, 0)
    game = rollAndMove(game, 6, 0)
    expect(game.tokens[0][0]).toBe(14)

    const after = roll(game, 6)
    expect(after.last).toEqual({ kind: 'forfeit', seat: 0 })
    expect(after.turn).toBe(2)
    expect(after.tokens[0][0]).toBe(14)
    expect(phaseOf(after)).toBe('roll')
  })

  it('gives another roll for a 6 no token can use, up to the third', () => {
    let game = gameOf({
      active: [0, 2],
      tokens: { 0: [53, HOME, HOME, HOME] },
    })
    game = roll(game, 6)
    expect(game.last).toEqual({ kind: 'stuck', seat: 0, roll: 6 })
    expect(game.turn).toBe(0)
    game = roll(game, 6)
    expect(game.turn).toBe(0)
    game = roll(game, 6)
    expect(game.last?.kind).toBe('forfeit')
    expect(game.turn).toBe(2)
  })

  it('starts the count of sixes again every turn', () => {
    let game = gameOf({
      active: [0, 2],
      tokens: { 0: [2, Y, Y, Y], 2: [2, Y, Y, Y] },
    })
    game = rollAndMove(game, 6, 0)
    game = rollAndMove(game, 6, 0)
    game = rollAndMove(game, 1, 0) // Ruby's turn ends with two sixes counted
    expect(game.turn).toBe(2)
    expect(game.sixes).toBe(0)

    game = rollAndMove(game, 6, 0)
    expect(game.sixes).toBe(1)
    expect(game.turn).toBe(2)
  })
})

describe('captures and safe squares', () => {
  // Ruby 11 is square 11; Amber 40 is square (26 + 40) % 52 = 14.
  const facing = gameOf({
    active: [0, 2],
    tokens: { 0: [11, Y, Y, Y], 2: [40, Y, Y, Y] },
  })

  it('sends an opponent on an ordinary square back to its yard', () => {
    const game = rollAndMove(facing, 3, 0)
    expect(game.tokens[0][0]).toBe(14)
    expect(game.tokens[2][0]).toBe(YARD)
    expect(game.last).toMatchObject({
      kind: 'moved',
      captured: [{ seat: 2, token: 0 }],
    })
  })

  it('sends back every opponent sharing the square', () => {
    const game = rollAndMove(
      gameOf({
        active: [0, 1, 2],
        // Jade 1 is square 14 too, and so is Amber's second token.
        tokens: { 0: [11, Y, Y, Y], 1: [1, Y, Y, Y], 2: [40, 40, Y, Y] },
      }),
      3,
      0,
    )
    expect(game.tokens[1][0]).toBe(YARD)
    expect(game.tokens[2]).toEqual([Y, Y, Y, Y])
  })

  it('captures nothing on a star square', () => {
    // Amber 47 is square 21, a star; Ruby 18 + 3 lands there too.
    const game = rollAndMove(
      gameOf({
        active: [0, 2],
        tokens: { 0: [18, Y, Y, Y], 2: [47, Y, Y, Y] },
      }),
      3,
      0,
    )
    expect(trackSquare(0, game.tokens[0][0])).toBe(21)
    expect(game.tokens[2][0]).toBe(47)
  })

  it('captures nothing on a start square', () => {
    // Amber 0 sits on its own start, square 26; Ruby 23 + 3 lands there.
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [23, Y, Y, Y], 2: [0, Y, Y, Y] } }),
      3,
      0,
    )
    expect(game.tokens[0][0]).toBe(26)
    expect(game.tokens[2][0]).toBe(0)
  })

  it('lets a player’s own tokens share a square', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [10, 14, Y, Y] } }),
      4,
      0,
    )
    expect(game.tokens[0]).toEqual([14, 14, Y, Y])
  })

  it('does not let two of a player’s tokens block an opponent', () => {
    const game = rollAndMove(
      gameOf({
        active: [0, 2],
        turn: 2,
        tokens: { 0: [14, 14, Y, Y], 2: [36, Y, Y, Y] },
      }),
      5,
      0,
    )
    // Amber 36 is square 10; it passes Ruby's pair on square 14 to square 15.
    expect(game.tokens[2][0]).toBe(41)
    expect(game.tokens[0]).toEqual([14, 14, Y, Y])
  })

  it('captures nothing when passing over a token', () => {
    const game = rollAndMove(facing, 5, 0)
    expect(game.tokens[0][0]).toBe(16)
    expect(game.tokens[2][0]).toBe(40)
  })

  it('captures nothing in a home column', () => {
    const game = gameOf({
      active: [0, 2],
      tokens: { 0: [50, Y, Y, Y], 2: [53, Y, Y, Y] },
    })
    expect(victims(game, 0, 53)).toEqual([])
  })

  it('lists the opponents within one roll of a square', () => {
    // Ruby 33 is square 33; Amber's token on square 36 is three ahead of it.
    const game = gameOf({
      active: [0, 2],
      tokens: { 0: [33, Y, Y, Y], 2: [10, Y, Y, Y] },
    })
    expect(threats(game, 2, 36)).toBe(1)
    expect(threats(game, 2, 40)).toBe(0) // seven ahead
    expect(threats(game, 2, 34)).toBe(0) // a star
  })

  it('does not count a threat from a token about to turn into its home column', () => {
    // Ruby 49 is square 49; square 51 is two ahead, but Ruby turns off at 50.
    const game = gameOf({ active: [0, 2], tokens: { 0: [49, Y, Y, Y] } })
    expect(threats(game, 2, 51)).toBe(0)
    expect(threats(game, 2, 50)).toBe(1)
  })
})

describe('the home column and finishing', () => {
  it('takes a token home on an exact roll and counts it', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [53, Y, Y, Y] } }),
      3,
      0,
    )
    expect(game.tokens[0][0]).toBe(HOME)
    expect(homeCount(game, 0)).toBe(1)
  })

  it('will not move a token past home', () => {
    for (const value of [4, 5, 6]) expect(canMove(53, value)).toBe(false)
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [53, Y, Y, Y] } }),
      5,
    )
    expect(game.last).toEqual({ kind: 'stuck', seat: 0, roll: 5 })
    expect(game.turn).toBe(2)
  })

  it('moves a token nearer home on a smaller roll', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [53, Y, Y, Y] } }),
      2,
      0,
    )
    expect(game.tokens[0][0]).toBe(55)
  })

  it('turns a token into its own home column after one lap', () => {
    for (const seat of [0, 1, 2, 3] as const) {
      const game = rollAndMove(
        gameOf({
          active: [0, 1, 2, 3],
          turn: seat,
          tokens: { [seat]: [49, Y, Y, Y] },
        }),
        4,
        0,
      )
      expect(game.tokens[seat][0]).toBe(53)
      expect(trackSquare(seat, 53)).toBeNull()
    }
  })

  it('never puts a token into another seat’s home column', () => {
    // Jade passes Ruby's home-column entry (square 50) without turning in.
    const game = rollAndMove(
      gameOf({ active: [0, 1], turn: 1, tokens: { 1: [35, Y, Y, Y] } }),
      5,
      0,
    )
    expect(trackSquare(1, game.tokens[1][0])).toBe(1)
  })
})

describe('passing the turn', () => {
  it('passes with a message when no token can move', () => {
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [Y, Y, 54, HOME] } }),
      4,
    )
    expect(game.last).toEqual({ kind: 'stuck', seat: 0, roll: 4 })
    expect(game.turn).toBe(2)
  })

  it('goes clockwise among the seats in play, skipping empty corners', () => {
    let game = newGame([0, 1, 2])
    const order = [game.turn]
    for (let i = 0; i < 3; i++) {
      game = roll(game, 3)
      order.push(game.turn)
    }
    expect(order).toEqual([0, 1, 2, 0])
  })

  it('goes between opposite corners with two players', () => {
    expect(roll(newGame([0, 2]), 3).turn).toBe(2)
    expect(roll(newGame([0, 2], 2), 3).turn).toBe(0)
  })
})

describe('winning', () => {
  const nearly = gameOf({
    active: [0, 2],
    tokens: { 0: [54, HOME, HOME, HOME] },
  })

  it('wins at once on the fourth token home', () => {
    const game = rollAndMove(nearly, 2, 0)
    expect(game.winner).toBe(0)
    expect(phaseOf(game)).toBe('over')
  })

  it('accepts no rolls or moves once won', () => {
    const game = rollAndMove(nearly, 2, 0)
    expect(roll(game, 3)).toBe(game)
    expect(move(game, 0)).toBe(game)
    expect(legalTokens(game, 6)).toEqual([])
  })

  it('wins on a 6 without another roll', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [50, HOME, HOME, HOME] } }),
      6,
      0,
    )
    expect(game.winner).toBe(0)
    expect(game.roll).toBeNull()
  })
})

describe('edge cases', () => {
  it('sends a captured token back to the yard, where only a 6 frees it', () => {
    // Ruby 11 + 3 lands on Amber 40 (square 14).
    let game = rollAndMove(
      gameOf({
        active: [0, 2],
        tokens: { 0: [11, Y, Y, Y], 2: [40, Y, Y, Y] },
      }),
      3,
      0,
    )
    expect(game.tokens[2]).toEqual([Y, Y, Y, Y])
    expect(game.turn).toBe(2)
    for (const value of [1, 2, 3, 4, 5]) {
      expect(legalTokens(game, value)).toEqual([])
    }
    game = roll(game, 4)
    expect(game.last).toEqual({ kind: 'stuck', seat: 2, roll: 4 })
    expect(game.turn).toBe(0)
  })

  it('captures nothing when leaving the yard onto an occupied start square', () => {
    // Amber's token sits on Ruby's start square (Amber progress 26 is
    // square 0); Ruby coming out on a 6 shares it.
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 2: [26, Y, Y, Y] } }),
      6,
      0,
    )
    expect(game.tokens[0][0]).toBe(0)
    expect(game.tokens[2][0]).toBe(26)
  })

  it('offers only the tokens an overshoot does not rule out', () => {
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [54, 52, 20, HOME] } }),
      3,
    )
    expect(movableTokens(game)).toEqual([1, 2])
  })

  it('declares the win on the move home and accepts nothing after it', () => {
    const game = rollAndMove(
      gameOf({ active: [0, 2], tokens: { 0: [HOME, HOME, HOME, 55] } }),
      1,
      3,
    )
    expect(game.winner).toBe(0)
    expect(phaseOf(game)).toBe('over')
    expect(roll(game, 6)).toBe(game)
  })

  it('lets every player in a four-seat game take a turn in order', () => {
    let game = newGame([0, 1, 2, 3], 2)
    const order: number[] = []
    for (let i = 0; i < 5; i++) {
      order.push(game.turn)
      game = roll(game, 1)
    }
    expect(order).toEqual([2, 3, 0, 1, 2])
  })
})

describe('roll and move guards', () => {
  it('ignores a second roll while one is waiting', () => {
    const game = roll(newGame([0, 2]), 6)
    expect(roll(game, 6)).toBe(game)
  })

  it('ignores a move with nothing rolled', () => {
    const game = gameOf({ active: [0, 2], tokens: { 0: [5, Y, Y, Y] } })
    expect(move(game, 0)).toBe(game)
  })

  it('ignores a token the roll cannot move', () => {
    const game = roll(
      gameOf({ active: [0, 2], tokens: { 0: [5, Y, Y, Y] } }),
      3,
    )
    expect(move(game, 1)).toBe(game)
  })

  it('never mutates the game it was given', () => {
    const before = gameOf({
      active: [0, 2],
      tokens: { 0: [11, Y, Y, Y], 2: [40, Y, Y, Y] },
    })
    const copy = JSON.parse(JSON.stringify(before))
    rollAndMove(before, 3, 0)
    expect(before).toEqual(copy)
  })
})

describe('rollDie', () => {
  it('produces every face from 1 to 6', () => {
    expect(rollDie(() => 0)).toBe(1)
    expect(rollDie(() => 0.999)).toBe(6)
    expect(rollDie(faces(4))).toBe(4)
  })
})

describe('openingRoll', () => {
  it('lets the highest roll go first', () => {
    const result = openingRoll([0, 1, 2, 3], faces(2, 5, 3, 1))
    expect(result.first).toBe(1)
    expect(result.rounds).toEqual([
      [
        { seat: 0, roll: 2 },
        { seat: 1, roll: 5 },
        { seat: 2, roll: 3 },
        { seat: 3, roll: 1 },
      ],
    ])
  })

  it('re-rolls only the players tied for highest', () => {
    const result = openingRoll([0, 1, 2, 3], faces(6, 2, 6, 6, 3, 5, 1))
    expect(result.rounds).toHaveLength(2)
    expect(result.rounds[1].map((r) => r.seat)).toEqual([0, 2, 3])
    expect(result.first).toBe(2)
  })

  it('cannot hang on a die that always ties', () => {
    const result = openingRoll([0, 2], () => 0)
    expect(result.rounds).toHaveLength(MAX_OPENING_ROUNDS)
    expect(result.first).toBe(0)
  })
})
