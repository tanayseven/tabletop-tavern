import { describe, expect, it } from 'vitest'
import { BOX_IDS, choose, newGame, roll, type Game } from './game'
import {
  dieLabel,
  listNames,
  promptText,
  scoreButtonLabel,
  scoredText,
} from './text'

const nameOf = (seat: number) => `Player ${seat + 1}`

function d(faces: string): number[] {
  return Array.from(faces, Number)
}

/** Fills every box of every seat with one roll of `faces` per turn. */
function finish(game: Game, faces: (seat: number) => string): Game {
  for (const box of BOX_IDS) {
    for (let s = 0; s < game.sheets.length; s++) {
      game = choose(roll(game, d(faces(game.turn))), box)
    }
  }
  return game
}

describe('status line', () => {
  it('names the last score, its box and how many rolls it took', () => {
    const game = choose(roll(newGame(2), d('66651')), 'sixes')
    expect(scoredText(game.last!, nameOf)).toBe(
      'Player 1 scored 18 in Sixes after 1 roll.',
    )
    expect(promptText(game, false, false, nameOf)).toBe(
      "Player 2's turn — roll the dice.",
    )
  })

  it('counts the rolls used', () => {
    let game = roll(newGame(1), d('12345'))
    expect(promptText(game, false, false, nameOf)).toBe(
      "Player 1's turn — roll 1 of 3: hold dice and roll again, or choose a box.",
    )
    game = roll(roll(game, d('12345')), d('12345'))
    expect(promptText(game, false, false, nameOf)).toBe(
      "Player 1's turn — no rolls left: choose a box.",
    )
  })

  it('says what the computer is doing', () => {
    const game = newGame(1)
    expect(promptText(game, false, true, () => 'Computer 1')).toBe(
      'Computer 1 is rolling…',
    )
  })

  it('names the winner, a shared win, or a solo final score', () => {
    const won = finish(newGame(2), (seat) => (seat === 0 ? '66666' : '11111'))
    expect(promptText(won, true, false, nameOf)).toMatch(
      /^Game over — Player 1 wins with \d+\.$/,
    )
    const tied = finish(newGame(3), () => '33333')
    expect(promptText(tied, true, false, nameOf)).toMatch(
      /^Game over — shared win: Player 1, Player 2 and Player 3 with \d+ each\.$/,
    )
    const solo = finish(newGame(1), () => '22222')
    expect(promptText(solo, true, false, nameOf)).toMatch(
      /^Game over — final score \d+\.$/,
    )
  })

  it('joins names in plain English', () => {
    expect(listNames(['A'])).toBe('A')
    expect(listNames(['A', 'B'])).toBe('A and B')
  })
})

describe('screen reader labels', () => {
  it('announces each die with its value and whether it is held', () => {
    expect(dieLabel(0, 1, true)).toBe('Die 1: 1, held')
    expect(dieLabel(1, 1, false)).toBe('Die 2: 1')
    expect(dieLabel(4, 0, false)).toBe('Die 5: not rolled')
  })

  it('announces a box by name and the points it would score', () => {
    expect(scoreButtonLabel('Threes', 9)).toBe('Score Threes for 9 points')
    expect(scoreButtonLabel('Ones', 1)).toBe('Score Ones for 1 point')
  })
})
