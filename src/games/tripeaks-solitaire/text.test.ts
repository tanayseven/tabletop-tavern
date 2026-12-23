import { describe, expect, it } from 'vitest'
import { CHAIN, chainGame, gameFor } from './fixtures'
import { play, turnStock, type Game } from './game'
import { describeStat } from '../shared/hud/stat'
import { describeOutcome, statsOf, statusText, stockLabel } from './text'

describe('statusText', () => {
  it('names the pile and the ranks that fit', () => {
    const game = gameFor({ pile: '7H' })
    expect(statusText(game)).toBe(
      'Pile: 7 of hearts. Play a 6 or an 8, or turn a card from the stock.',
    )
  })

  it('offers a King and a 2 on an Ace only when King and Ace connect', () => {
    expect(statusText(gameFor({ pile: 'AH' }))).toMatch(
      /Play a King or a 2, or/,
    )
    expect(statusText(gameFor({ pile: 'AH', connect: false }))).toMatch(
      /Play a 2, or/,
    )
  })

  it('puts the last result first', () => {
    const game = gameFor({ pile: 'KH' })
    expect(statusText(game, 'Hello.')).toMatch(/^Hello\. Pile: King of hearts/)
  })

  it('reports a win with the final score and stock bonus', () => {
    let game: Game = chainGame()
    for (const place of CHAIN) game = play(game, place).game
    expect(statusText(game)).toBe(
      'All three peaks cleared — you win! Final score 581, including 115 for 23 cards left in the stock.',
    )
  })

  it('leaves the stock bonus out of a win with the stock gone through', () => {
    let game: Game = { ...chainGame(), stock: [] }
    for (const place of CHAIN) game = play(game, place).game
    expect(game.result).toBe('won')
    expect(statusText(game)).toBe(
      'All three peaks cleared — you win! Final score 466.',
    )
  })
})

describe('describeOutcome', () => {
  const SEVENS = {
    tableau: { 18: '8S', 20: '7S', 21: '9D' },
    pile: '7H',
  }

  it('says what a card scored', () => {
    expect(describeOutcome(play(gameFor(SEVENS), 18))).toBe(
      'Played the 8 of spades for 1 point.',
    )
  })

  it('gives a reason for a refusal', () => {
    expect(describeOutcome(play(gameFor(SEVENS), 20))).toBe(
      "The 7 of spades can't go on the 7 of hearts: it must be one rank higher or lower.",
    )
    const kings = gameFor({ tableau: { 18: 'AS' }, pile: 'KH', connect: false })
    expect(describeOutcome(play(kings, 18))).toBe(
      "The Ace of spades can't go on the King of hearts: King and Ace don't connect in this game.",
    )
  })

  it('says a stock turn ends the run', () => {
    const game = gameFor({ pile: '7H', stockFirst: ['5H'] })
    expect(describeOutcome(turnStock(game))).toBe(
      'Turned the 5 of hearts from the stock; the run starts again.',
    )
  })

  it('names a cleared peak and its bonus', () => {
    let game: Game = chainGame()
    for (const place of CHAIN.slice(0, 9)) game = play(game, place).game
    expect(describeOutcome(play(game, 0))).toBe(
      'Played the Jack of spades for 10 points. Peak cleared: 15 bonus points.',
    )
  })
})

describe('labels', () => {
  it('counts the stock, and says when it is empty', () => {
    const game = gameFor({ pile: '7H' })
    expect(stockLabel(game)).toBe('Stock, 23 cards left. Turn one over')
    expect(stockLabel({ ...game, stock: [] })).toBe('Stock, empty')
  })

  it('tallies score, run and peaks', () => {
    expect(statsOf(gameFor({ pile: '7H' })).map(describeStat)).toEqual([
      'Score: 0',
      'Run: 0',
      'Peaks: 0 of 3',
    ])
  })
})
