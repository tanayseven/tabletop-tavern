import { describe, expect, it } from 'vitest'
import { seededRng } from '../shared/random'
import { rigged, type Rig } from './fixtures'
import { ACTIONS, deal, dealerStep, type Action, type Game } from './game'
import { linesFor } from './history'

const rng = seededRng(1)

/** Everything a rigged round says, from the deal to the result. */
function round(top: string[], actions: Action[] = [], rig: Rig = {}) {
  let game: Game = rigged({ top, ...rig })
  const said: string[] = []
  const step = (next: Game) => {
    for (const { text, speaker } of linesFor(game, next)) {
      said.push(speaker ? `${speaker.name}: ${text}` : text)
    }
    game = next
  }
  step(deal(game, rng))
  for (const action of actions) step(ACTIONS[action](game, rng))
  while (game.phase === 'dealer') step(dealerStep(game, rng))
  return said
}

describe('Twenty-One history', () => {
  it('names the hole card only once it is turned over', () => {
    expect(
      round(['9S', '6C', '7D', 'TH', '2S', '3D'], ['hit', 'stand']),
    ).toEqual([
      'New hand',
      'You: 9♠, 7♦: 16',
      'Dealer: Shows 6♣',
      'You: Hit 2♠: 18',
      'You: Stood on 18',
      'Dealer: Turned over 10♥: 16',
      'Dealer: Drew 3♦: 19',
      'You lost this hand',
    ])
  })

  it('shows both dealer cards when the deal settles the hand', () => {
    expect(round(['9S', 'AC', '7D', 'KH'])).toEqual([
      'New hand',
      'You: 9♠, 7♦: 16',
      'Dealer: A♣, K♥: Natural 21',
      'You lost this hand',
    ])
  })

  it('numbers the hands after a split', () => {
    expect(
      round(
        ['8S', '6C', '8D', 'TH', '3S', 'TD', '5H', 'KC', '5D'],
        ['split', 'hit', 'hit'],
      ).slice(3),
    ).toEqual([
      'You: Split 8♠ and 8♦',
      'You: Hand 1: Dealt 3♠: 11',
      'You: Hand 1: Hit 10♦: 21',
      'You: Hand 2: Dealt 5♥: 13',
      'You: Hand 2: Hit K♣: Bust (23)',
      'Dealer: Turned over 10♥: 16',
      expect.stringMatching(/^Dealer: Drew /),
      expect.stringMatching(/^This round: /),
    ])
  })
})
