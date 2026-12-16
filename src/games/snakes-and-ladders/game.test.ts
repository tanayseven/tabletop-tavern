import { describe, expect, it } from 'vitest'
import {
  choose,
  newGame,
  nextSeat,
  outcome,
  roll,
  rollDice,
  rollDie,
  winner,
  type Game,
  type Rules,
} from './game'
import { NAMED_LAYOUTS, START, type Layout } from './layouts'

const classic = NAMED_LAYOUTS.classic

/** The plain game on the Classic-style board, with any rule switched on. */
function rules(changes: Partial<Rules> = {}): Rules {
  return {
    layout: classic,
    overshoot: 'bounce',
    sixAgain: false,
    sendBack: false,
    playOn: false,
    chooseDie: false,
    ...changes,
  }
}

/** A game part-way through: tokens on the given squares, `turn` to roll. */
function at(positions: number[], turn = 0, changes: Partial<Game> = {}): Game {
  return {
    ...newGame(positions.length),
    positions,
    turn,
    turnStart: positions[turn],
    ...changes,
  }
}

/** Rolls each die in turn for whoever is on turn. */
function rollAll(game: Game, r: Rules, dice: number[]): Game {
  return dice.reduce((g, d) => roll(g, r, [d]), game)
}

const empty: Layout = { ladders: [], snakes: [] }

describe('newGame', () => {
  it('gives only the seats in play a token, all off the board', () => {
    expect(newGame(2).positions).toEqual([START, START])
    expect(newGame(4).positions).toEqual([0, 0, 0, 0])
  })

  it('starts with Player 1', () => {
    expect(newGame(3).turn).toBe(0)
  })
})

describe('turn order', () => {
  it('goes in seat order and wraps round after the last seat', () => {
    const r = rules({ layout: empty })
    let game = newGame(3)
    const turns: number[] = []
    for (let k = 0; k < 4; k++) {
      turns.push(game.turn)
      game = roll(game, r, [1])
    }
    expect(turns).toEqual([0, 1, 2, 0])
    expect(game.positions).toEqual([2, 1, 1])
  })

  it('skips seats that have finished', () => {
    const game = at([10, 100, 20], 0, { places: [1] })
    expect(nextSeat(game, 0)).toBe(2)
    expect(nextSeat(game, 2)).toBe(0)
  })
})

describe('moving', () => {
  it('moves a first roll from the start to the square of that number', () => {
    const game = roll(newGame(2), rules({ layout: empty }), [3])
    expect(game.positions[0]).toBe(3)
  })

  it('counts squares one at a time along the path', () => {
    const o = outcome(empty, 'bounce', 8, 4)
    expect(o.path).toEqual([9, 10, 11, 12])
  })

  it('ignores a ladder foot or snake head passed over', () => {
    // From 2, a roll of 5 passes the ladder at 4 and lands on 7.
    const o = outcome(classic, 'bounce', 2, 5)
    expect(o.path).toContain(4)
    expect(o.final).toBe(7)
    expect(o.jump).toBeNull()
  })

  it('lets tokens share a square with send-back off', () => {
    const game = roll(at([5, 8]), rules({ layout: empty }), [3])
    expect(game.positions).toEqual([8, 8])
    expect(game.last?.sentBack).toEqual([])
  })

  it('refuses the wrong number of dice', () => {
    const game = newGame(2)
    expect(roll(game, rules(), [1, 2])).toBe(game)
    expect(roll(game, rules({ chooseDie: true }), [3])).toBe(game)
  })
})

describe('snakes and ladders', () => {
  it('climbs from a ladder foot', () => {
    const game = roll(at([24, 0]), rules(), [4])
    expect(game.positions[0]).toBe(76)
    expect(game.last?.outcome?.jump).toBe('ladder')
  })

  it('slides from a snake head', () => {
    const game = roll(at([30, 0]), rules(), [2])
    expect(game.positions[0]).toBe(10)
    expect(game.last?.outcome?.jump).toBe('snake')
  })

  it('does nothing on a ladder top or a snake tail', () => {
    expect(roll(at([70, 0]), rules(), [6]).positions[0]).toBe(76)
    expect(roll(at([5, 0]), rules(), [5]).positions[0]).toBe(10)
  })
})

describe('reaching 100', () => {
  it('wins on an exact roll and ends the game at once', () => {
    const game = roll(at([97, 50]), rules(), [3])
    expect(game.positions[0]).toBe(100)
    expect(game.over).toBe(true)
    expect(winner(game)).toBe(0)
    expect(game.last?.place).toBe(1)
    // Nothing more can be rolled.
    expect(roll(game, rules(), [1])).toBe(game)
  })

  it('bounces back by the amount left over', () => {
    const o = outcome(classic, 'bounce', 97, 4)
    expect(o.path).toEqual([98, 99, 100, 99])
    expect(o.bounced).toBe(true)
    expect(o.final).toBe(99)
  })

  it('takes a snake a bounce finishes on', () => {
    // From 97, a 5 bounces back to 98 and slides down to 79.
    const game = roll(at([97, 0]), rules(), [5])
    expect(game.last?.outcome?.landed).toBe(98)
    expect(game.positions[0]).toBe(79)
  })

  it('leaves the token where it is under stay put', () => {
    for (const die of [4, 5, 6]) {
      const game = roll(at([97, 0]), rules({ overshoot: 'stay' }), [die])
      expect(game.positions[0]).toBe(97)
      expect(game.last?.outcome?.stayed).toBe(true)
      expect(game.turn).toBe(1)
    }
  })

  it('lets a computer seat win and stops the game for everyone', () => {
    // The rules don't know who is the computer, which is the point: the
    // second seat's win ends the game exactly as the first seat's would.
    const game = roll(at([10, 97], 1), rules(), [3])
    expect(game.over).toBe(true)
    expect(winner(game)).toBe(1)
  })
})

describe('another roll on a six', () => {
  const r = rules({ layout: empty, sixAgain: true })

  it('passes the turn on a six when the rule is off', () => {
    const game = roll(newGame(2), rules({ layout: empty }), [6])
    expect(game.turn).toBe(1)
  })

  it('rolls again straight away on a six', () => {
    const game = roll(newGame(2), r, [6])
    expect(game.turn).toBe(0)
    expect(game.last?.rollAgain).toBe(true)
    expect(roll(game, r, [2]).turn).toBe(1)
  })

  it('forfeits on a third six, back to where the turn began', () => {
    const game = rollAll(at([10, 0]), r, [6, 6, 6])
    expect(game.positions[0]).toBe(10)
    expect(game.turn).toBe(1)
    expect(game.last?.outcome).toBeNull()
    expect(game.last?.forfeitedTo).toBe(10)
  })

  it('counts sixes afresh each turn', () => {
    const game = rollAll(at([10, 20]), r, [6, 6, 1, 3, 6])
    // Player 1: 6, 6, 1 -> 23. Player 2: 3 -> 23. Player 1 again: a six.
    expect(game.positions).toEqual([29, 23])
    expect(game.turn).toBe(0)
    expect(game.sixes).toBe(1)
  })

  it('finishes on a six that lands on 100, with no further roll', () => {
    const game = roll(at([94, 0]), r, [6])
    expect(game.over).toBe(true)
    expect(game.last?.rollAgain).toBe(false)
  })

  it('counts the die moved by under "choose your die"', () => {
    const both = rules({ layout: empty, sixAgain: true, chooseDie: true })
    let game = roll(newGame(2), both, [6, 2])
    game = choose(game, both, 1)
    // Moved by the 2: the six that was discarded earns nothing.
    expect(game.turn).toBe(1)

    game = roll(newGame(2), both, [2, 6])
    game = choose(game, both, 1)
    expect(game.turn).toBe(0)
    expect(game.last?.rollAgain).toBe(true)
  })
})

describe('send back on landing', () => {
  const r = rules({ layout: empty, sendBack: true })

  it('sends tokens already on the square back to the start', () => {
    const game = roll(at([5, 8, 8]), r, [3])
    expect(game.positions).toEqual([8, 0, 0])
    expect(game.last?.sentBack).toEqual([1, 2])
  })

  it('applies to the square after a ladder or snake', () => {
    const withLadder = rules({ sendBack: true })
    // 24 + 4 = 28, up the ladder to 76, where Player 2 stands.
    const game = roll(at([24, 76]), withLadder, [4])
    expect(game.positions).toEqual([76, 0])

    // Standing on the foot itself is safe: the arrival doesn't stop there.
    const passing = roll(at([24, 28]), withLadder, [4])
    expect(passing.positions).toEqual([76, 28])
  })

  it('never sends back a token that has finished', () => {
    const playOn = rules({ layout: empty, sendBack: true, playOn: true })
    const game = roll(at([97, 100, 10], 0, { places: [1] }), playOn, [3])
    expect(game.positions).toEqual([100, 100, 10])
  })
})

describe('playing on for places', () => {
  const r = rules({ layout: empty, playOn: true })

  it('takes the finisher out of the turn order and carries on', () => {
    const game = roll(at([97, 10, 20]), r, [3])
    expect(game.over).toBe(false)
    expect(game.places).toEqual([0])
    expect(game.turn).toBe(1)
    const later = rollAll(game, r, [1, 1])
    // Player 1 is skipped: the turn comes back round to Player 2.
    expect(later.turn).toBe(1)
    expect(later.positions[0]).toBe(100)
  })

  it('decides places in order and gives the last one away', () => {
    let game = roll(at([97, 98, 10]), r, [3])
    expect(game.places).toEqual([0])
    game = roll(game, r, [2])
    expect(game.over).toBe(true)
    expect(game.places).toEqual([0, 1, 2])
    expect(game.last?.place).toBe(2)
    expect(game.last?.lastSeat).toBe(2)
    // Player 3 never rolled: still where they were.
    expect(game.positions[2]).toBe(10)
  })

  it('ends at the first finisher when the rule is off', () => {
    const game = roll(at([97, 98, 10]), rules({ layout: empty }), [3])
    expect(game.over).toBe(true)
    expect(game.places).toEqual([0])
  })
})

describe('choose your die', () => {
  const r = rules({ layout: empty, chooseDie: true })

  it('waits for a choice after rolling two dice', () => {
    const game = roll(newGame(2), r, [2, 5])
    expect(game.pending).toEqual([2, 5])
    expect(game.positions[0]).toBe(0)
    // No second roll until the choice is made.
    expect(roll(game, r, [1, 1])).toBe(game)
  })

  it('moves by the chosen die and discards the other', () => {
    const game = choose(roll(newGame(2), r, [2, 5]), r, 1)
    expect(game.positions[0]).toBe(5)
    expect(game.pending).toBeNull()
    expect(game.last?.dice).toEqual([2, 5])
    expect(game.last?.moved).toBe(5)
    expect(game.turn).toBe(1)
  })

  it('has nothing to choose before a roll', () => {
    const game = newGame(2)
    expect(choose(game, r, 0)).toBe(game)
  })
})

describe('dice', () => {
  it('rolls every face about equally often', () => {
    let state = 12345
    // A fixed linear congruential sequence, so the test can't flake.
    const rng = () => {
      state = (state * 1103515245 + 12345) % 2147483648
      return state / 2147483648
    }
    const counts = [0, 0, 0, 0, 0, 0]
    const rolls = 60_000
    for (let k = 0; k < rolls; k++) counts[rollDie(rng) - 1] += 1
    for (const count of counts) {
      expect(count / rolls).toBeGreaterThan(1 / 6 - 0.01)
      expect(count / rolls).toBeLessThan(1 / 6 + 0.01)
    }
  })

  it('only ever rolls 1 to 6', () => {
    expect(rollDie(() => 0)).toBe(1)
    expect(rollDie(() => 0.999_999)).toBe(6)
  })

  it('rolls two dice only under "choose your die"', () => {
    expect(rollDice(rules())).toHaveLength(1)
    expect(rollDice(rules({ chooseDie: true }))).toHaveLength(2)
  })
})

describe('edge cases', () => {
  it('refuses a second roll while a choice of dice is pending', () => {
    const r = rules({ chooseDie: true })
    const pending = roll(newGame(2), r, [3, 4])
    expect(roll(pending, r, [5, 6])).toBe(pending)
  })

  it('does the same thing with either die when both show one number', () => {
    const r = rules({ chooseDie: true })
    const pending = roll(newGame(2), r, [5, 5])
    expect(choose(pending, r, 0).positions).toEqual(
      choose(pending, r, 1).positions,
    )
  })

  it('still finishes on an exact roll under stay put', () => {
    const game = roll(at([97, 0]), rules({ overshoot: 'stay' }), [3])
    expect(game.over).toBe(true)
    expect(winner(game)).toBe(0)
  })

  it('climbs a ladder that a bounce finishes on', () => {
    const layout: Layout = { ladders: [{ from: 96, to: 99 }], snakes: [] }
    // From 99, a 5 goes 100, then back down 99, 98, 97, 96.
    const result = outcome(layout, 'bounce', 99, 5)
    expect(result.landed).toBe(96)
    expect(result.final).toBe(99)
    expect(result.bounced).toBe(true)
    expect(result.jump).toBe('ladder')
  })

  it('forfeits back to where the turn began, even after a ladder', () => {
    const r = rules({ sixAgain: true })
    // 22 + 6 = 28, up the ladder to 76; 76 + 6 = 82; then a third six.
    const game = rollAll(at([22, 0]), r, [6, 6, 6])
    expect(game.positions[0]).toBe(22)
    expect(game.turn).toBe(1)
    expect(game.turnStart).toBe(0)
  })

  it('sends back a token standing on the tail a snake slides to', () => {
    const r = rules({ sendBack: true })
    // 29 + 3 = 32, down the snake to 10, where Player 2 stands.
    const game = roll(at([29, 10]), r, [3])
    expect(game.positions).toEqual([10, 0])
    expect(game.last?.sentBack).toEqual([1])
  })

  it('passes the turn on when a six finishes a token while playing on', () => {
    const r = rules({ layout: empty, sixAgain: true, playOn: true })
    const game = roll(at([94, 10, 20]), r, [6])
    expect(game.places).toEqual([0])
    expect(game.over).toBe(false)
    expect(game.turn).toBe(1)
    expect(game.sixes).toBe(0)
  })

  it('wraps from the last seat back to Player 1 in a four-player game', () => {
    const game = rollAll(newGame(4), rules({ layout: empty }), [1, 1, 1, 1])
    expect(game.turn).toBe(0)
    expect(game.positions).toEqual([1, 1, 1, 1])
  })
})
