import { describe, expect, it } from 'vitest'
import { rigged, riggedAndSettled } from './fixtures'
import { leave, newGame } from './game'
import {
  chips,
  dealerTotalText,
  handTotalText,
  notesText,
  resultText,
  shoeText,
  signed,
  statusText,
} from './status'
import { seeded } from './fixtures'

describe('numbers', () => {
  it('groups thousands and signs with a true minus', () => {
    expect(chips(1240)).toBe('1,240')
    expect(signed(150)).toBe('+150')
    expect(signed(-100)).toBe('−100')
    expect(signed(0)).toBe('0')
  })
})

describe('totals', () => {
  it('reads a natural as Blackjack', () => {
    const game = rigged({ deal: true, bet: 100, top: ['AS', '9H', 'KD', '7C'] })
    expect(handTotalText(game.hands[0])).toBe('Blackjack')
  })

  it('reads a two-card 21 after a split as Soft 21, not Blackjack', () => {
    const game = rigged({
      bet: 100,
      top: ['AS', '9H', 'AD', '7C', 'KH', '5S', '2C'],
      actions: ['split'],
    })
    expect(handTotalText(game.hands[0])).toBe('Soft 21')
    expect(handTotalText(game.hands[1])).toBe('Soft 16')
  })

  it('shows only the upcard while the hole card is down', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    expect(dealerTotalText(game)).toBe('Showing 9')
    const ace = rigged({ deal: true, bet: 100, top: ['TS', 'AH', '7D', '5C'] })
    expect(dealerTotalText(ace)).toBe('Showing an ace')
  })

  it('shows the dealer’s real total once turned over', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['TS', 'AH', '8D', '6C'],
      actions: ['stand'],
    })
    expect(dealerTotalText(settled)).toBe('Soft 17')
  })
})

describe('results', () => {
  it('writes every result in words', () => {
    const split = riggedAndSettled({
      bet: 100,
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(split.hands.map(resultText)).toEqual(['Win +100', 'Lose −100'])

    const blackjack = rigged({
      deal: true,
      bet: 100,
      top: ['AS', '9H', 'KD', '7C'],
    })
    expect(resultText(blackjack.hands[0])).toBe('Blackjack +150')

    const bust = rigged({
      bet: 100,
      top: ['TS', '9H', '6D', '8C', 'KC'],
      actions: ['hit'],
    })
    expect(resultText(bust.hands[0])).toBe('Bust −100')

    const push = riggedAndSettled({
      bet: 100,
      top: ['5S', 'TH', '6D', '6C', 'KD', '5H'],
      actions: ['hit'],
    })
    expect(resultText(push.hands[0])).toBe('Push')
  })

  it('writes nothing for a hand still in play', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    expect(resultText(game.hands[0])).toBe('')
  })
})

describe('statusText', () => {
  it('asks for a bet before the first hand', () => {
    expect(statusText(newGame(6, seeded(1)))).toBe(
      'Place your bet, then press Deal.',
    )
  })

  it('names the hand in play, its total and the choices', () => {
    const game = rigged({
      bet: 100,
      top: ['8S', '9H', '8D', '7C', '3H', 'TS'],
      actions: ['split'],
    })
    expect(statusText(game)).toBe(
      'Hand 1 of 2: 11. Dealer shows 9. Hit, stand or double?',
    )
  })

  it('offers split when the pair can be split', () => {
    const game = rigged({ deal: true, bet: 100, top: ['8S', '9H', '8D', '7C'] })
    expect(statusText(game)).toBe(
      'Your hand: 16. Dealer shows 9. Hit, stand, double or split?',
    )
  })

  it('names the dealer’s turn', () => {
    const game = rigged({
      bet: 100,
      top: ['TS', '9H', '8D', '8C'],
      actions: ['stand'],
    })
    expect(statusText(game)).toBe('Dealer plays…')
  })

  it('gives the overall change for the round', () => {
    const even = riggedAndSettled({
      bet: 100,
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(statusText(even)).toBe(
      'You came out even this hand. Place your next bet.',
    )
    const lost = riggedAndSettled({
      bet: 70,
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(statusText(lost)).toBe(
      'You lost 70 chips this hand. Place your next bet.',
    )
  })

  it('reports running out of chips', () => {
    const broke = riggedAndSettled({
      chips: 105,
      bet: 100,
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(statusText(broke)).toBe(
      'Out of chips — the session is over with 5 chips left.',
    )
  })

  it('reports leaving the table against the 1,000 started with', () => {
    expect(statusText(leave(rigged({ chips: 1240 })))).toBe(
      'You left the table with 1,240 chips — up 240 on the 1,000 you started with.',
    )
    expect(statusText(leave(rigged({ chips: 620 })))).toMatch(/down 380/)
    expect(statusText(leave(rigged({ chips: 1000 })))).toMatch(/— even on/)
  })
})

describe('notes and the shoe counter', () => {
  it('says the dealer checked under an ace', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['TS', 'AH', '7D', '5C'],
    })
    expect(notesText(game)).toBe(
      'The dealer checked for blackjack and has none.',
    )
  })

  it('counts the cards left in the shoe', () => {
    expect(shoeText(newGame(1, seeded(1)))).toBe(
      'Cards left in the shoe: 52 of 52',
    )
  })
})
