import { describe, expect, it } from 'vitest'
import {
  bank,
  canContinue,
  choiceScore,
  diceToRoll,
  gameOf,
  hasScore,
  isFinalTurn,
  isHotDice,
  newGame,
  nextRollSize,
  outcome,
  roll,
  rollDie,
  rollFaces,
  scoreSet,
  TARGET,
  toggle,
  type Face,
  type Game,
} from './game'

/** Chooses the dice at these tray indices, one tap each. */
function tap(game: Game, ...indices: number[]): Game {
  return indices.reduce(toggle, game)
}

function faces(game: Game): (Face | null)[] {
  return game.dice.map((die) => die.face)
}

describe('scoreSet', () => {
  it('scores a single 1 at 100 and a single 5 at 50', () => {
    expect(scoreSet([1])).toBe(100)
    expect(scoreSet([5])).toBe(50)
    expect(scoreSet([1, 5])).toBe(150)
  })

  it('scores three of a kind at 100 times the face', () => {
    expect(scoreSet([2, 2, 2])).toBe(200)
    expect(scoreSet([3, 3, 3])).toBe(300)
    expect(scoreSet([4, 4, 4])).toBe(400)
    expect(scoreSet([5, 5, 5])).toBe(500)
    expect(scoreSet([6, 6, 6])).toBe(600)
  })

  it('scores three 1s at 1,000', () => {
    expect(scoreSet([1, 1, 1])).toBe(1000)
  })

  it('scores four, five and six of a kind at 1,000, 2,000 and 3,000', () => {
    expect(scoreSet([4, 4, 4, 4])).toBe(1000)
    expect(scoreSet([3, 3, 3, 3, 3])).toBe(2000)
    expect(scoreSet([2, 2, 2, 2, 2, 2])).toBe(3000)
    expect(scoreSet([1, 1, 1, 1, 1, 1])).toBe(3000)
  })

  it('scores a straight at 1,500', () => {
    expect(scoreSet([3, 1, 6, 2, 5, 4])).toBe(1500)
  })

  it('scores three pairs at 1,500', () => {
    expect(scoreSet([2, 2, 3, 3, 6, 6])).toBe(1500)
  })

  it('scores four of a kind with a pair at 1,500', () => {
    expect(scoreSet([4, 4, 4, 4, 2, 2])).toBe(1500)
  })

  it('scores two triplets at 2,500', () => {
    expect(scoreSet([2, 2, 2, 6, 6, 6])).toBe(2500)
    // Two triplets beats 1,000 + 500 counted separately.
    expect(scoreSet([1, 1, 1, 5, 5, 5])).toBe(2500)
  })

  it('adds single 1s and 5s beside a triple', () => {
    expect(scoreSet([3, 3, 3, 1])).toBe(400)
    expect(scoreSet([3, 3, 3, 1, 5])).toBe(450)
  })

  it('counts four 1s the better way, at 1,100', () => {
    expect(scoreSet([1, 1, 1, 1])).toBe(1100)
    // ...and four 5s as four of a kind, not 500 + 50.
    expect(scoreSet([5, 5, 5, 5])).toBe(1000)
    expect(scoreSet([1, 1, 1, 1, 1])).toBe(2000)
  })

  it('refuses a choice with a non-scoring die in it', () => {
    expect(scoreSet([1, 2])).toBeNull()
    expect(scoreSet([2])).toBeNull()
    expect(scoreSet([2, 2])).toBeNull()
    expect(scoreSet([1, 1, 2, 2])).toBeNull()
    expect(scoreSet([])).toBeNull()
  })

  it('needs all six dice for a straight or three pairs', () => {
    expect(scoreSet([1, 2, 3, 4, 5])).toBeNull()
    expect(scoreSet([2, 2, 3, 3])).toBeNull()
  })
})

describe('hasScore', () => {
  it('finds a 1, a 5, a triple or a six-dice combination', () => {
    expect(hasScore([2, 3, 4, 6, 6, 1])).toBe(true)
    expect(hasScore([2, 3, 4, 6, 6, 5])).toBe(true)
    expect(hasScore([2, 3, 3, 3])).toBe(true)
    expect(hasScore([2, 2, 3, 3, 4, 4])).toBe(true)
  })

  it('finds nothing in a farkle', () => {
    expect(hasScore([2, 3, 4, 6, 6, 2])).toBe(false)
    expect(hasScore([4])).toBe(false)
  })
})

describe('starting a turn', () => {
  it('lets seat 0, the player chosen to roll first, roll first', () => {
    const game = newGame()
    expect(game.turn).toBe(0)
    expect(game.phase).toBe('roll')
    expect(diceToRoll(game)).toBe(6)
  })

  it('rolls all six dice from the rng', () => {
    // 0 is a 1; just under 1 is a 6.
    const game = roll(newGame(), () => 0)
    expect(faces(game)).toEqual([1, 1, 1, 1, 1, 1])
    expect(game.phase).toBe('choose')
    expect(rollDie(() => 0.9999)).toBe(6)
  })

  it('refuses a roll of the wrong number of dice', () => {
    const game = newGame()
    expect(rollFaces(game, [1, 2, 3])).toBe(game)
  })

  it('cannot bank at the start of a turn', () => {
    const game = newGame()
    expect(bank(game)).toBe(game)
  })
})

describe('choosing dice', () => {
  const rolled = rollFaces(newGame(), [1, 5, 2, 3, 4, 6].reverse() as Face[])
  // Tray: 6, 4, 3, 2, 5, 1

  it('keeps Roll and Bank unavailable until a scoring set is chosen', () => {
    expect(canContinue(rolled)).toBe(false)
    expect(bank(rolled)).toBe(rolled)
    expect(roll(rolled, () => 0)).toBe(rolled)
  })

  it('scores the choice as it is made', () => {
    const one = tap(rolled, 5)
    expect(choiceScore(one)).toBe(100)
    expect(canContinue(one)).toBe(true)
    expect(choiceScore(tap(one, 4))).toBe(150)
  })

  it('treats a choice with a non-scoring die as no set at all', () => {
    const bad = tap(rolled, 5, 0)
    expect(choiceScore(bad)).toBeNull()
    expect(canContinue(bad)).toBe(false)
    expect(bank(bad)).toBe(bad)
  })

  it('puts a chosen die back when it is tapped again', () => {
    const again = tap(rolled, 5, 5)
    expect(again.dice[5].state).toBe('free')
    expect(canContinue(again)).toBe(false)
  })

  it('never lets a die set aside earlier be chosen again', () => {
    const game = gameOf({ aside: [1], faces: [5, 2, 3, 4, 6] })
    expect(toggle(game, 0)).toBe(game)
  })
})

describe('rolling on, hot dice and farkles', () => {
  it('rolls only the dice that are left', () => {
    const game = tap(rollFaces(newGame(), [1, 2, 3, 4, 6, 6]), 0)
    expect(nextRollSize(game)).toBe(5)
    const next = rollFaces(game, [5, 5, 2, 3, 4])

    expect(next.turnTotal).toBe(100)
    expect(next.dice[0]).toEqual({ face: 1, state: 'aside' })
    expect(faces(next)).toEqual([1, 5, 5, 2, 3, 4])
    // Six dice won't fit five slots.
    expect(rollFaces(game, [1, 1, 1, 1, 1, 1])).toBe(game)
  })

  it('farkles a roll with nothing in it: the turn total is lost and the turn passes', () => {
    const game = tap(
      gameOf({ faces: [1, 1, 2, 3, 4, 6], turnTotal: 300 }),
      0,
      1,
    )
    const next = rollFaces(game, [2, 3, 4, 6])

    expect(next.turn).toBe(1)
    expect(next.phase).toBe('roll')
    expect(next.scores).toEqual([0, 0])
    expect(next.last).toEqual({
      kind: 'farkle',
      seat: 0,
      faces: [2, 3, 4, 6],
      lost: 500,
    })
  })

  it('passes the turn on a first-roll farkle with the score untouched', () => {
    const game: Game = { ...newGame(), scores: [800, 0] }
    const next = rollFaces(game, [2, 3, 4, 6, 6, 2])
    expect(next.turn).toBe(1)
    expect(next.scores).toEqual([800, 0])
    expect(next.last).toMatchObject({ kind: 'farkle', lost: 0 })
  })

  it('gives hot dice when every die is set aside: all six roll again', () => {
    const game = tap(
      gameOf({ aside: [1, 5, 5], faces: [3, 3, 3], turnTotal: 200 }),
      3,
      4,
      5,
    )
    expect(isHotDice(game)).toBe(true)
    expect(nextRollSize(game)).toBe(6)

    const next = rollFaces(game, [1, 2, 3, 4, 6, 6])
    expect(next.turnTotal).toBe(500)
    expect(next.last).toMatchObject({ kind: 'rolled', hot: true })
    expect(next.dice.every((die) => die.state === 'free')).toBe(true)
    expect(faces(next)).toEqual([1, 2, 3, 4, 6, 6])
  })

  it('lets hot dice be banked instead', () => {
    const game = tap(
      gameOf({ aside: [1, 5, 5], faces: [3, 3, 3], turnTotal: 200 }),
      3,
      4,
      5,
    )
    expect(bank(game).scores).toEqual([500, 0])
  })

  it('loses the whole turn total to a farkle after hot dice', () => {
    const game = tap(gameOf({ faces: [1, 1, 1, 5, 5, 5] }), 0, 1, 2, 3, 4, 5)
    const next = rollFaces(game, [2, 3, 4, 6, 6, 2])
    expect(next.last).toMatchObject({ kind: 'farkle', lost: 2500 })
    expect(next.scores).toEqual([0, 0])
  })
})

describe('banking', () => {
  it('adds the turn total and the current choice, and passes the turn', () => {
    const game = tap(gameOf({ faces: [1, 2, 3, 4, 6, 6], turnTotal: 350 }), 0)
    const next = bank(game)
    expect(next.scores).toEqual([450, 0])
    expect(next.turn).toBe(1)
    expect(next.phase).toBe('roll')
    expect(next.turnTotal).toBe(0)
    expect(next.last).toEqual({ kind: 'banked', seat: 0, points: 450 })
  })

  it('never combines dice from different rolls', () => {
    // Two 1s set aside earlier and a third now are three single 1s.
    const game = tap(
      gameOf({ aside: [1, 1], faces: [1, 2, 3, 4], turnTotal: 200 }),
      2,
    )
    expect(choiceScore(game)).toBe(100)
    expect(bank(game).scores).toEqual([300, 0])
  })

  it('has no opening minimum: 50 points can be banked', () => {
    const game = tap(gameOf({ faces: [5, 2, 3, 4, 6, 6] }), 0)
    expect(bank(game).scores).toEqual([50, 0])
  })

  it('clears the aside marks for the next player', () => {
    const game = tap(gameOf({ aside: [1], faces: [5, 2, 3, 4, 6] }), 1)
    expect(bank(game).dice.every((die) => die.state === 'free')).toBe(true)
  })
})

describe('ending the game', () => {
  /** Seat `turn` about to bank `points` with a lone 1 chosen. */
  function aboutToBank(
    scores: [number, number],
    turnTotal: number,
    turn: 0 | 1 = 0,
    leader: 0 | 1 | null = null,
  ): Game {
    return tap(
      gameOf({ faces: [1, 2, 3, 4, 6, 6], turnTotal, scores, turn, leader }),
      0,
    )
  }

  it('gives the other player one final turn rather than ending', () => {
    const next = bank(aboutToBank([9_500, 4_000], 400))
    expect(next.scores).toEqual([TARGET, 4_000])
    expect(next.phase).toBe('roll')
    expect(next.turn).toBe(1)
    expect(next.leader).toBe(0)
    expect(isFinalTurn(next)).toBe(true)
    expect(outcome(next)).toEqual({ kind: 'in-progress' })
  })

  it('lets the final turn overtake the leader and win', () => {
    const next = bank(aboutToBank([10_000, 9_800], 200, 1, 0))
    expect(next.phase).toBe('over')
    expect(outcome(next)).toEqual({ kind: 'won', winner: 1 })
  })

  it('loses on a final turn that banks short of the leader', () => {
    const next = bank(aboutToBank([10_000, 2_000], 100, 1, 0))
    expect(next.phase).toBe('over')
    expect(next.scores).toEqual([10_000, 2_200])
    expect(outcome(next)).toEqual({ kind: 'won', winner: 0 })
  })

  it('loses on a final turn that farkles', () => {
    const game = aboutToBank([10_000, 9_000], 900, 1, 0)
    const next = rollFaces(game, [2, 3, 4, 6, 6])
    expect(next.phase).toBe('over')
    expect(outcome(next)).toEqual({ kind: 'won', winner: 0 })
  })

  it('calls equal scores after the final turn a draw', () => {
    const next = bank(aboutToBank([10_000, 9_000], 900, 1, 0))
    expect(next.scores).toEqual([10_000, 10_000])
    expect(outcome(next)).toEqual({ kind: 'draw' })
  })

  it('stops Roll, Bank and the dice once the game is over', () => {
    const over = bank(aboutToBank([10_000, 9_000], 900, 1, 0))
    expect(roll(over, () => 0)).toBe(over)
    expect(bank(over)).toBe(over)
    expect(toggle(over, 0)).toBe(over)
    expect(isFinalTurn(over)).toBe(false)
  })
})
