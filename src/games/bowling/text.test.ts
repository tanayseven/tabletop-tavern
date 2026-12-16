import { describe, expect, it } from 'vitest'
import { bowl, newGame, scoreSheet, type Game } from './game'
import {
  ballLabel,
  finalText,
  frameLabel,
  readout,
  releasedText,
  standingText,
} from './text'

describe('the readout', () => {
  it('names the start and the aim in words', () => {
    expect(readout(0, 0)).toBe('Start: centre · Aim: straight')
    expect(readout(3, 0.5)).toBe('Start: 3 boards right · Aim: 0.5° right')
    expect(readout(-1, -6)).toBe('Start: 1 board left · Aim: 6° left')
  })

  it('rounds a swinging aim to a tenth of a degree', () => {
    expect(readout(0, 2.3456)).toBe('Start: centre · Aim: 2.3° right')
  })
})

describe('labels', () => {
  it('names the ball, and the tenth frame', () => {
    expect(ballLabel(0, 0)).toBe('frame 1, ball 1')
    expect(ballLabel(9, 2)).toBe('frame 10, ball 3 of the tenth')
  })

  it('lists the standing pins in order', () => {
    expect(standingText([10, 7])).toBe('Standing: 7, 10 (2 of 10)')
    expect(standingText([])).toBe('Standing: none (0 of 10)')
  })

  it('reads a frame out with its marks, split and total', () => {
    const first = bowl(newGame(['Bowler 1']), [7, 10])
    const second = bowl(first.game, [])
    const third = bowl(second.game, [1, 2, 3, 4, 5, 6, 7, 8, 9])
    const sheet = scoreSheet(third.game.bowlers[0])
    expect(frameLabel(0, sheet[0])).toBe('Frame 1: 8 /, split, total 11')
    expect(frameLabel(2, sheet[2])).toBe('Frame 3: not bowled')
  })
})

describe('the final result', () => {
  function finish(names: string[], counts: number[]): Game {
    let game = newGame(names)
    for (const c of counts) {
      game = bowl(game, game.standing.slice(c)).game
    }
    return game
  }

  it('announces a winner and a tie', () => {
    const open = (a: number, b: number) =>
      Array.from({ length: 10 }, () => [a, b]).flat()
    const solo = finish(['Bowler 1'], open(3, 4))
    expect(finalText(solo)).toBe('Game over. Final score 70.')

    const interleave = (x: number[], y: number[]) =>
      Array.from({ length: 10 }, (_, f) => [
        ...x.slice(2 * f, 2 * f + 2),
        ...y.slice(2 * f, 2 * f + 2),
      ]).flat()
    const won = finish(
      ['Bowler 1', 'Bowler 2'],
      interleave(open(3, 4), open(4, 4)),
    )
    expect(finalText(won)).toBe('Game over. Bowler 2 wins with 80.')

    const tie = finish(
      ['Bowler 1', 'Bowler 2'],
      interleave(open(3, 4), open(4, 3)),
    )
    expect(finalText(tie)).toBe(
      'Game over. Tie at 70 between Bowler 1 and Bowler 2.',
    )
  })
})

describe('the released readout', () => {
  it('names only the start once the ball has gone', () => {
    expect(releasedText(0)).toBe('Released from centre.')
    expect(releasedText(10)).toBe('Released from 10 boards right.')
  })
})
