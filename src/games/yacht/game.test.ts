import { describe, expect, it } from 'vitest'
import {
  BOX_IDS,
  BOXES,
  canHold,
  canRoll,
  canScore,
  choose,
  isOver,
  leaders,
  newGame,
  openBoxes,
  playAgain,
  roll,
  rollFaces,
  score,
  toggleHold,
  total,
  type Box,
  type Game,
  type PlayerCount,
} from './game'

/** "33356" → [3, 3, 3, 5, 6]: dice written the way the doc writes them. */
function d(faces: string): number[] {
  return Array.from(faces, Number)
}

/** One whole turn: a single roll of `faces`, scored in `box`. */
function turn(game: Game, faces: string, box: Box): Game {
  const next = choose(roll(game, d(faces)), box)
  expect(next).not.toBe(game)
  return next
}

/** Twelve turns that fill every box, for 228 — the doc's own fixture. */
const FULL: [string, Box][] = [
  ['11123', 'ones'],
  ['22256', 'twos'],
  ['33345', 'threes'],
  ['44412', 'fours'],
  ['55513', 'fives'],
  ['66621', 'sixes'],
  ['22333', 'full-house'],
  ['44446', 'four-of-a-kind'],
  ['12345', 'little-straight'],
  ['23456', 'big-straight'],
  ['66554', 'choice'],
  ['33333', 'yacht'],
]

/** The same, but with Yacht scored as 0: 178. */
const NO_YACHT: [string, Box][] = [...FULL.slice(0, 11), ['12346', 'yacht']]

/** Plays each seat's turn list in seat order, stopping after `count` turns. */
function playTurns(
  players: PlayerCount,
  lists: [string, Box][][],
  count: number,
): Game {
  let game = newGame(players)
  for (let t = 0; t < count; t++) {
    const [faces, box] = lists[game.turn][Math.floor(t / players)]
    game = turn(game, faces, box)
  }
  return game
}

describe('rolling and holding', () => {
  it('rolls all five dice on the first roll', () => {
    const game = roll(newGame(1), d('31526'))
    expect(game.dice).toEqual([3, 1, 5, 2, 6])
    expect(game.rolls).toBe(1)
  })

  it('does not let a die be held before the first roll', () => {
    const game = newGame(1)
    expect(canHold(game)).toBe(false)
    expect(toggleHold(game, 0)).toBe(game)
  })

  it('keeps held dice and rolls the rest again', () => {
    let game = roll(newGame(1), d('11236'))
    game = toggleHold(toggleHold(game, 0), 1)
    game = roll(game, d('55555'))
    expect(game.dice).toEqual([1, 1, 5, 5, 5])
    expect(game.held).toEqual([true, true, false, false, false])
  })

  it('lets a held die be released before the next roll', () => {
    let game = roll(newGame(1), d('11236'))
    game = toggleHold(toggleHold(game, 0), 1)
    game = toggleHold(game, 1)
    game = roll(game, d('44444'))
    expect(game.dice).toEqual([1, 4, 4, 4, 4])
  })

  it('allows at most three rolls a turn', () => {
    let game = newGame(1)
    for (const faces of ['12346', '12355', '12666']) {
      expect(canRoll(game)).toBe(true)
      game = roll(game, d(faces))
    }
    expect(game.rolls).toBe(3)
    expect(canRoll(game)).toBe(false)
    expect(roll(game, d('11111'))).toBe(game)
    // Nothing left to roll for, so holding is over too.
    expect(canHold(game)).toBe(false)
    expect(canScore(game)).toBe(true)
  })

  it('lets a player score after the first roll', () => {
    const game = choose(roll(newGame(1), d('66651')), 'sixes')
    expect(game.sheets[0].sixes).toBe(18)
    expect(game.last).toEqual({ seat: 0, box: 'sixes', points: 18, rolls: 1 })
    // The next turn starts with nothing rolled.
    expect(game.rolls).toBe(0)
    expect(game.dice).toEqual([0, 0, 0, 0, 0])
  })

  it('rolls faces from 1 to 6 from the rng', () => {
    expect(rollFaces(() => 0)).toEqual([1, 1, 1, 1, 1])
    expect(rollFaces(() => 0.999)).toEqual([6, 6, 6, 6, 6])
  })
})

describe('scoring each box', () => {
  it('counts only the matching face in Ones to Sixes', () => {
    const dice = d('33356')
    expect(score('ones', dice)).toBe(0)
    expect(score('threes', dice)).toBe(9)
    expect(score('fives', dice)).toBe(5)
    expect(score('sixes', dice)).toBe(6)
  })

  it('scores a Full House as the total of all five dice', () => {
    expect(score('full-house', d('25255'))).toBe(19)
  })

  it('does not count five of a kind as a Full House', () => {
    expect(score('full-house', d('44444'))).toBe(0)
  })

  it('scores only the four matching dice in Four of a Kind', () => {
    expect(score('four-of-a-kind', d('44464'))).toBe(16)
    expect(score('four-of-a-kind', d('44466'))).toBe(0)
  })

  it('scores four of five of a kind in Four of a Kind', () => {
    expect(score('four-of-a-kind', d('66666'))).toBe(24)
  })

  it('scores 1-2-3-4-5 in any order as a Little Straight', () => {
    expect(score('little-straight', d('53142'))).toBe(30)
    expect(score('big-straight', d('53142'))).toBe(0)
  })

  it('scores 2-3-4-5-6 in any order as a Big Straight', () => {
    expect(score('big-straight', d('62534'))).toBe(30)
    expect(score('little-straight', d('62534'))).toBe(0)
  })

  it('does not count four in a run with an odd fifth die as a straight', () => {
    expect(score('little-straight', d('12346'))).toBe(0)
    expect(score('big-straight', d('12346'))).toBe(0)
    expect(score('little-straight', d('12345').slice(0, 4).concat(4))).toBe(0)
  })

  it('scores the total of all five dice in Choice', () => {
    expect(score('choice', d('64235'))).toBe(20)
  })

  it('scores 50 for a Yacht, and only for five of a kind', () => {
    expect(score('yacht', d('22222'))).toBe(50)
    expect(score('yacht', d('22221'))).toBe(0)
  })

  it('previews every box for the same dice', () => {
    const dice = d('33356')
    expect(BOX_IDS.map((box) => score(box, dice))).toEqual([
      0, 0, 9, 0, 5, 6, 0, 0, 0, 0, 20, 0,
    ])
  })

  it('lists the twelve boxes in sheet order, with short names', () => {
    expect(BOXES).toHaveLength(12)
    expect(BOXES.find((b) => b.id === 'four-of-a-kind')!.short).toBe(
      '4 of a Kind',
    )
  })
})

describe('choosing a box', () => {
  it('never lets a filled box be chosen again', () => {
    const game = roll(turn(newGame(1), '33345', 'threes'), d('33333'))
    expect(choose(game, 'threes')).toBe(game)
    expect(game.sheets[0].threes).toBe(9)
  })

  it('fills a box the dice do not fit with 0', () => {
    const game = turn(newGame(1), '12346', 'yacht')
    expect(game.sheets[0].yacht).toBe(0)
    expect(openBoxes(game.sheets[0])).not.toContain('yacht')
  })

  it('ends the turn and passes it to the next player', () => {
    const game = turn(newGame(2), '66651', 'sixes')
    expect(game.turn).toBe(1)
    expect(game.sheets[0].sixes).toBe(18)
    expect(game.rolls).toBe(0)
  })

  it('fills nothing before the first roll', () => {
    const game = newGame(1)
    expect(canScore(game)).toBe(false)
    expect(choose(game, 'choice')).toBe(game)
  })
})

describe('turn order and the end of the game', () => {
  it('takes turns in seat order, then back to the first', () => {
    let game = newGame(3)
    expect(game.turn).toBe(0)
    game = turn(game, '11123', 'ones')
    expect(game.turn).toBe(1)
    game = turn(game, '22256', 'twos')
    expect(game.turn).toBe(2)
    game = turn(game, '33345', 'threes')
    expect(game.sheets[2].threes).toBe(9)
    expect(game.turn).toBe(0)
  })

  it('ends when every box is filled, and the highest total wins', () => {
    let game = playTurns(2, [FULL, NO_YACHT], 23)
    expect(isOver(game)).toBe(false)
    expect(game.turn).toBe(1)
    game = turn(game, '12346', 'yacht')
    expect(isOver(game)).toBe(true)
    expect(game.sheets.map(total)).toEqual([228, 178])
    expect(leaders(game)).toEqual([0])
    // Nothing more can happen.
    expect(roll(game, d('11111'))).toBe(game)
  })

  it('shares the win on a tie for the highest total', () => {
    let game = playTurns(2, [FULL, NO_YACHT], 23)
    game = turn(game, '33333', 'yacht')
    expect(game.sheets.map(total)).toEqual([228, 228])
    expect(leaders(game)).toEqual([0, 1])
  })

  it('ends a solo game after twelve turns', () => {
    let game = playTurns(1, [FULL], 11)
    expect(isOver(game)).toBe(false)
    game = turn(game, '33333', 'yacht')
    expect(isOver(game)).toBe(true)
    expect(total(game.sheets[0])).toBe(228)
  })

  it('can reach the most anyone can make, 297', () => {
    const best: [string, Box][] = [
      ['11111', 'ones'],
      ['22222', 'twos'],
      ['33333', 'threes'],
      ['44444', 'fours'],
      ['55555', 'fives'],
      ['66666', 'sixes'],
      ['66655', 'full-house'],
      ['66666', 'four-of-a-kind'],
      ['12345', 'little-straight'],
      ['23456', 'big-straight'],
      ['66666', 'choice'],
      ['66666', 'yacht'],
    ]
    expect(total(playTurns(1, [best], 12).sheets[0])).toBe(297)
  })

  it('plays again with the same seats, the first turn moving on', () => {
    const over = playTurns(2, [FULL, FULL], 24)
    expect(isOver(over)).toBe(true)
    const again = playAgain(over)
    expect(again.sheets).toHaveLength(2)
    expect(again.turn).toBe(1)
    expect(again.first).toBe(1)
    expect(again.sheets.every((s) => openBoxes(s).length === 12)).toBe(true)
    // And round again after the last seat.
    expect(playAgain(again).turn).toBe(0)
  })
})
