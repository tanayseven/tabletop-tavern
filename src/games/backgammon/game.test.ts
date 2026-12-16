import { describe, expect, it } from 'vitest'
import {
  allPlays,
  BAR,
  currentSteps,
  diceFor,
  gameAt,
  legalSteps,
  move,
  newGame,
  OFF,
  openingRoll,
  pips,
  positionOf,
  resultOf,
  rollDice,
  rollDie,
  START_LAYOUT,
  startPosition,
  undo,
  type Game,
  type Layout,
  type Step,
} from './game'

/**
 * Positions are written in each side's own numbering, exactly as the doc's
 * test cases are. Light is the side whose numbers match the doc's board, so a
 * Light move reads the same here as in the doc; a Dark point n is printed on
 * that board as 25 - n.
 */
const START = START_LAYOUT
const FULL: Layout = { 7: 1, 3: 1, 2: 13 }
const FULL_DARK: Layout = { 24: 2, 21: 2, 20: 2, 6: 9 }
const RACE_DARK: Layout = { 13: 5, 8: 5, 6: 5 }
const CLOSED: Layout = { 6: 2, 5: 2, 4: 2, 3: 2, 2: 2, 1: 2, 8: 3 }

function lightToMove(light: Layout, dark: Layout, roll: [number, number]) {
  return gameAt(positionOf(light, dark), 'light', roll)
}

/** The destinations offered from `from`, each once, in order. */
function targetsFrom(game: Game, from: number): number[] {
  const steps = currentSteps(game).filter((s) => s.from === from)
  return [...new Set(steps.map((s) => s.to))].sort((a, b) => a - b)
}

function sources(game: Game): number[] {
  return [...new Set(currentSteps(game).map((s) => s.from))].sort(
    (a, b) => a - b,
  )
}

describe('the starting position', () => {
  it('sets up both sides with 2, 5, 3 and 5 checkers', () => {
    const position = startPosition()
    for (const side of ['light', 'dark'] as const) {
      expect(position[side][24]).toBe(2)
      expect(position[side][13]).toBe(5)
      expect(position[side][8]).toBe(3)
      expect(position[side][6]).toBe(5)
      expect(position[side][OFF]).toBe(0)
      expect(position[side][BAR]).toBe(0)
    }
  })

  it('starts both pip counts at 167', () => {
    expect(pips(startPosition(), 'light')).toBe(167)
    expect(pips(startPosition(), 'dark')).toBe(167)
  })

  it('begins with the opening roll and nobody on turn', () => {
    const game = newGame()
    expect(game.phase).toBe('opening')
    expect(game.turn).toBeNull()
  })

  it('refuses more than fifteen checkers', () => {
    expect(() => positionOf({ 6: 16 }, {})).toThrow()
  })
})

describe('the opening roll', () => {
  it('rolls again on a tie, showing no dice and moving nobody', () => {
    const tied = openingRoll(newGame(), 3, 3)
    expect(tied.phase).toBe('opening')
    expect(tied.turn).toBeNull()
    expect(tied.roll).toBeNull()
    expect(tied.last).toEqual({ kind: 'opening-tie', die: 3 })

    const decided = openingRoll(tied, 6, 1)
    expect(decided.turn).toBe('light')
    expect(decided.roll).toEqual([6, 1])
    expect(decided.dice).toEqual([6, 1])
  })

  it('lets the higher die start, playing both numbers', () => {
    const game = openingRoll(newGame(), 2, 5)
    expect(game.turn).toBe('dark')
    expect(game.phase).toBe('move')
    expect(game.roll).toEqual([5, 2])
    expect(game.last).toEqual({
      kind: 'opening',
      light: 2,
      dark: 5,
      first: 'dark',
    })
  })

  it('is ignored once the game has begun', () => {
    const game = openingRoll(newGame(), 6, 1)
    expect(openingRoll(game, 4, 2)).toBe(game)
  })
})

describe('rollDie', () => {
  it('maps the whole of [0, 1) onto one to six', () => {
    expect(rollDie(() => 0)).toBe(1)
    expect(rollDie(() => 0.5)).toBe(4)
    expect(rollDie(() => 0.9999)).toBe(6)
  })
})

describe('moving checkers', () => {
  it('moves a checker exactly the number on a die', () => {
    const game = gameAt(startPosition(), 'light', [6, 1])
    expect(targetsFrom(game, 8)).toEqual([2, 7])

    const after = move(game, 8, 2)
    expect(after.position.light[2]).toBe(1)
    expect(after.position.light[8]).toBe(2)
    expect(after.dice).toEqual([1])
  })

  it('never offers a point held by two or more opposing checkers', () => {
    const game = gameAt(startPosition(), 'light', [6, 5])
    // 19 is five away from 24, and Dark holds it (its own 6 point).
    expect(targetsFrom(game, 24)).toEqual([18])
    expect(move(game, 24, 19)).toBe(game)
  })

  it('plays a double four times before the turn passes', () => {
    let game = gameAt(startPosition(), 'light', [3, 3])
    expect(game.dice).toEqual([3, 3, 3, 3])
    game = move(game, 8, 5)
    game = move(game, 8, 5)
    game = move(game, 6, 3)
    expect(game.turn).toBe('light')
    game = move(game, 6, 3)
    expect(game.turn).toBe('dark')
    expect(game.phase).toBe('roll')
  })

  it('hits a lone opposing checker, sending it to the bar', () => {
    const game = lightToMove(START, { 23: 1, 22: 1, 13: 5, 8: 3, 6: 5 }, [3, 1])
    expect(pips(game.position, 'dark')).toBe(164)

    const after = move(game, 6, 3)
    expect(after.position.dark[22]).toBe(0)
    expect(after.position.dark[BAR]).toBe(1)
    expect(after.played).toEqual([{ from: 6, to: 3, die: 3, hit: true }])
    expect(pips(after.position, 'dark')).toBe(167)
  })

  it('lets one checker use both dice, stopping on an open point', () => {
    let game = gameAt(startPosition(), 'light', [6, 5])
    game = move(game, 24, 18)
    game = move(game, 18, 13)
    expect(game.position.light[24]).toBe(1)
    expect(game.position.light[13]).toBe(6)
    expect(game.turn).toBe('dark')
  })
})

describe('the bar', () => {
  it('must be emptied before anything else moves', () => {
    const game = lightToMove(
      { 25: 1, 24: 1, 13: 5, 8: 3, 6: 5 },
      { 24: 2, 13: 4, 8: 3, 6: 5, 5: 1 },
      [4, 2],
    )
    expect(sources(game)).toEqual([BAR])
    expect(move(game, 13, 9)).toBe(game)
    // Entry is into Dark's home board: Light's 21 with the 4, 23 with the 2.
    expect(targetsFrom(game, BAR)).toEqual([21, 23])
  })

  it('passes the turn when the home board is closed', () => {
    const position = positionOf({ 25: 1, 13: 5, 8: 4, 7: 5 }, CLOSED)
    const game = gameAt(position, 'light', [6, 3])
    expect(game.turn).toBe('dark')
    expect(game.phase).toBe('roll')
    expect(game.position).toEqual(position)
    expect(game.last).toEqual({ kind: 'no-move', side: 'light', roll: [6, 3] })
  })

  it('with two on the bar, only uses dice that enter', () => {
    const game = lightToMove(
      { 25: 2, 13: 5, 8: 3, 6: 5 },
      { 24: 2, 13: 4, 8: 3, 6: 4, 5: 2 },
      [6, 4],
    )
    expect(targetsFrom(game, BAR)).toEqual([21])

    const after = move(game, BAR, 21)
    expect(after.turn).toBe('dark')
    expect(after.position.light[BAR]).toBe(1)
    expect(after.last).toMatchObject({ kind: 'played', unused: [6] })
  })
})

describe('using the dice in full', () => {
  it('refuses a move that would leave the other die unplayable', () => {
    const game = lightToMove(FULL, FULL_DARK, [6, 1])
    expect(sources(game)).toEqual([7])
    expect(move(game, 3, 2)).toBe(game)

    let after = move(game, 7, 6)
    expect(targetsFrom(after, 6)).toEqual([OFF])
    after = move(after, 6, OFF)
    expect(after.position.light[OFF]).toBe(1)
    expect(after.turn).toBe('dark')
  })

  it('plays the larger die when only one of them can be played', () => {
    const game = lightToMove(
      { 12: 1, 2: 14 },
      { 24: 2, 6: 5, 5: 4, 4: 4 },
      [6, 5],
    )
    // 7 is open, but taking it leaves the 6 unplayable, and so does the 6
    // leave the 5: either die but not both, so it must be the 6.
    expect(targetsFrom(game, 12)).toEqual([6])

    const after = move(game, 12, 6)
    expect(after.turn).toBe('dark')
    expect(after.last).toMatchObject({ kind: 'played', unused: [5] })
  })

  it('plays the smaller die when the larger cannot be played at all', () => {
    // The 6 from 12 lands on Dark's made 19 (Light's 6); the 5 reaches 7, but
    // from there the 6 would land on Dark's made 24 (Light's 1). Nothing is
    // home, so nothing bears off: only the 5 can be played.
    const dark: Layout = { 24: 2, 19: 2, 13: 11 }
    const game = lightToMove({ 12: 1, 2: 14 }, dark, [6, 5])
    expect(sources(game)).toEqual([12])
    expect(targetsFrom(game, 12)).toEqual([7])

    const after = move(game, 12, 7)
    expect(after.turn).toBe('dark')
    expect(after.last).toMatchObject({ kind: 'played', unused: [6] })

    const plays = allPlays(positionOf({ 12: 1, 2: 14 }, dark), 'light', [6, 5])
    expect(plays.map((p) => p.steps.map((s) => [s.from, s.to]))).toEqual([
      [[12, 7]],
    ])
  })

  it('plays as many of a double as possible', () => {
    let game = lightToMove(FULL, FULL_DARK, [1, 1])
    game = move(game, 7, 6)
    game = move(game, 3, 2)
    expect(game.turn).toBe('dark')
    expect(game.last).toMatchObject({ kind: 'played', unused: [1, 1] })
  })

  it('passes the turn when no move is possible at all', () => {
    const game = lightToMove(FULL, FULL_DARK, [6, 6])
    expect(game.turn).toBe('dark')
    expect(game.last).toEqual({ kind: 'no-move', side: 'light', roll: [6, 6] })
  })
})

describe('bearing off', () => {
  it('waits until all fifteen are home', () => {
    let game = lightToMove(
      { 7: 1, 6: 4, 5: 4, 4: 3, 3: 2, 2: 1 },
      RACE_DARK,
      [6, 2],
    )
    expect(targetsFrom(game, 2)).toEqual([])
    game = move(game, 7, 1)
    expect(targetsFrom(game, 2)).toEqual([OFF])
  })

  it('bears off from the point matching the die', () => {
    const game = lightToMove(
      { 6: 3, 5: 3, 4: 3, 3: 2, 2: 2, 1: 2 },
      RACE_DARK,
      [4, 1],
    )
    expect(targetsFrom(game, 4)).toContain(OFF)
    expect(move(game, 4, OFF).position.light[OFF]).toBe(1)
  })

  it('bears off from the highest point with a higher die', () => {
    let game = lightToMove({ 3: 3, 2: 4, 1: 2 }, RACE_DARK, [6, 5])
    expect(targetsFrom(game, 3)).toEqual([OFF])
    game = move(game, 3, OFF)
    expect(targetsFrom(game, 3)).toEqual([OFF])
    game = move(game, 3, OFF)
    expect(game.position.light[OFF]).toBe(8)
  })

  it('spends the smaller die when either would bear off', () => {
    const game = lightToMove({ 3: 3, 2: 4, 1: 2 }, RACE_DARK, [6, 5])
    expect(move(game, 3, OFF).dice).toEqual([6])
  })

  it('moves from a higher point before a higher die may bear off', () => {
    let game = lightToMove({ 5: 1, 2: 2, 1: 3 }, RACE_DARK, [4, 3])
    expect(sources(game)).toEqual([5])
    game = move(game, 5, 1)
    expect(targetsFrom(game, 2)).toEqual([OFF])
    game = move(game, 2, OFF)
    expect(game.position.light[OFF]).toBe(10)
  })

  it('stops bearing off while a hit checker is still on its way home', () => {
    let game = lightToMove(
      { 25: 1, 6: 3, 5: 3, 4: 2 },
      { 22: 1, 13: 5, 8: 5, 6: 4 },
      [5, 3],
    )
    game = move(game, BAR, 20)
    expect(game.position.light[20]).toBe(1)
    expect(targetsFrom(game, 6)).toEqual([3])
  })
})

describe('winning and scoring', () => {
  it('scores a single game when the loser has borne off', () => {
    const game = move(lightToMove({ 2: 1 }, { 6: 5, 5: 5, 4: 2 }, [6, 5]), 2, 0)
    expect(game.phase).toBe('over')
    expect(game.result).toEqual({ winner: 'light', points: 1 })
  })

  it('scores a gammon when the loser has borne off nothing', () => {
    const game = move(lightToMove({ 2: 1 }, { 6: 5, 5: 5, 4: 5 }, [6, 5]), 2, 0)
    expect(game.result).toEqual({ winner: 'light', points: 2 })
  })

  it("scores a backgammon with a loser in the winner's home board", () => {
    const game = move(
      lightToMove({ 2: 1 }, { 21: 1, 6: 5, 5: 5, 4: 4 }, [6, 5]),
      2,
      0,
    )
    expect(game.result).toEqual({ winner: 'light', points: 3 })
  })

  it('scores a backgammon with a loser on the bar', () => {
    expect(resultOf(positionOf({}, { 25: 1, 6: 14 }), 'light')).toBe(3)
  })

  it('ends at once, even with dice left unplayed', () => {
    const game = move(lightToMove({ 2: 1 }, RACE_DARK, [6, 1]), 2, OFF)
    expect(game.phase).toBe('over')
    expect(currentSteps(game)).toEqual([])
  })

  it('offers the winning bear-off even when a longer play exists', () => {
    // 2 to 1 then off would use both dice; bearing off with the 6 wins now.
    const game = lightToMove({ 2: 1 }, RACE_DARK, [6, 1])
    expect(targetsFrom(game, 2)).toContain(OFF)
  })
})

describe('turns and undo', () => {
  it('takes back steps one at a time, then stops', () => {
    const start = gameAt(startPosition(), 'light', [3, 3])
    let game = move(start, 8, 5)
    game = move(game, 8, 5)
    expect(game.position.light[8]).toBe(1)

    game = undo(game)
    expect(game.position.light[8]).toBe(2)
    expect(game.dice).toHaveLength(3)

    game = undo(game)
    expect(game.position).toEqual(start.position)
    expect(game.dice).toEqual([3, 3, 3, 3])
    expect(undo(game)).toBe(game)
  })

  it('ends the turn by itself once the dice are used', () => {
    let game = gameAt(startPosition(), 'light', [6, 1])
    game = move(game, 13, 7)
    game = move(game, 8, 7)
    expect(game.phase).toBe('roll')
    expect(game.turn).toBe('dark')
    expect(game.last).toMatchObject({
      kind: 'played',
      side: 'light',
      steps: [
        { from: 13, to: 7, die: 6, hit: false },
        { from: 8, to: 7, die: 1, hit: false },
      ],
    })
  })

  it('cannot undo a finished turn', () => {
    let game = gameAt(startPosition(), 'light', [6, 1])
    game = move(game, 13, 7)
    game = move(game, 8, 7)
    expect(undo(game)).toBe(game)
  })

  it('ignores opposing checkers and moves out of turn', () => {
    const game = gameAt(startPosition(), 'light', [6, 5])
    // Light's point 1 holds Dark's checkers (Dark's own 24).
    expect(move(game, 1, 0)).toBe(game)
    expect(rollDice(game, [4, 4])).toBe(game)
  })

  it('rolls for the side on turn', () => {
    let game = gameAt(startPosition(), 'light', [6, 1])
    game = move(game, 13, 7)
    game = move(game, 8, 7)
    game = rollDice(game, [4, 2])
    expect(game.turn).toBe('dark')
    expect(game.phase).toBe('move')
    expect(game.dice).toEqual([4, 2])
  })
})

describe('allPlays', () => {
  it('finds the distinct finished positions for an opening roll', () => {
    const plays = allPlays(startPosition(), 'light', diceFor([3, 1]))
    const keys = plays.map((p) => JSON.stringify(p.position))
    expect(new Set(keys).size).toBe(plays.length)
    // Every play uses both dice.
    for (const play of plays) expect(play.steps).toHaveLength(2)
  })

  it('agrees with legalSteps about what may be played first', () => {
    const cases: [Layout, Layout, [number, number]][] = [
      [FULL, FULL_DARK, [6, 1]],
      [{ 12: 1, 2: 14 }, { 24: 2, 6: 5, 5: 4, 4: 4 }, [6, 5]],
      [START, START, [5, 5]],
      [
        { 25: 2, 13: 5, 8: 3, 6: 5 },
        { 24: 2, 13: 4, 8: 3, 6: 4, 5: 2 },
        [6, 4],
      ],
    ]
    for (const [light, dark, roll] of cases) {
      const position = positionOf(light, dark)
      const dice = diceFor(roll)
      const firsts = new Set(
        allPlays(position, 'light', dice).map(
          (p) => `${p.steps[0].from}/${p.steps[0].to}`,
        ),
      )
      const legal = new Set(
        legalSteps(position, 'light', dice).map(
          (s: Step) => `${s.from}/${s.to}`,
        ),
      )
      // allPlays keeps one route per position, so its firsts are a subset.
      for (const first of firsts) expect(legal).toContain(first)
    }
  })

  it('returns nothing when nothing can move', () => {
    expect(
      allPlays(positionOf(FULL, FULL_DARK), 'light', diceFor([6, 6])),
    ).toEqual([])
  })
})
