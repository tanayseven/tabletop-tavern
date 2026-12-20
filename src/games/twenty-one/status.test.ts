import { describe, expect, it } from 'vitest'
import { rigged, riggedAndSettled } from './fixtures'
import { newGame } from './game'
import {
  dealerTotalText,
  handTotalText,
  notesText,
  resultText,
  shoeText,
  statusText,
  tallyLabel,
  tallyText,
} from './status'
import { seededRng } from '../shared/random'

describe('totals', () => {
  it('reads a two-card 21 as Natural 21', () => {
    const game = rigged({ deal: true, top: ['AS', '9H', 'KD', '7C'] })
    expect(handTotalText(game.hands[0])).toBe('Natural 21')
  })

  it('reads a two-card 21 after a split as Soft 21, not a natural', () => {
    const game = rigged({
      top: ['AS', '9H', 'AD', '7C', 'KH', '5S', '2C'],
      actions: ['split'],
    })
    expect(handTotalText(game.hands[0])).toBe('Soft 21')
    expect(handTotalText(game.hands[1])).toBe('Soft 16')
  })

  it('shows only the upcard while the hole card is down', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    expect(dealerTotalText(game)).toBe('Showing 9')
    const ace = rigged({ deal: true, top: ['TS', 'AH', '7D', '5C'] })
    expect(dealerTotalText(ace)).toBe('Showing an ace')
  })

  it('shows the dealer’s real total once turned over', () => {
    const settled = riggedAndSettled({
      top: ['TS', 'AH', '8D', '6C'],
      actions: ['stand'],
    })
    expect(dealerTotalText(settled)).toBe('Soft 17')
    const natural = rigged({ deal: true, top: ['TS', 'KH', '9D', 'AC'] })
    expect(dealerTotalText(natural)).toBe('Natural 21')
  })
})

describe('results', () => {
  it('writes every result in a word', () => {
    const split = riggedAndSettled({
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(split.hands.map(resultText)).toEqual(['Win', 'Lose'])

    const natural = rigged({ deal: true, top: ['AS', '9H', 'KD', '7C'] })
    expect(resultText(natural.hands[0])).toBe('Win')

    const bust = rigged({
      top: ['TS', '9H', '6D', '8C', 'KC'],
      actions: ['hit'],
    })
    expect(resultText(bust.hands[0])).toBe('Bust')

    const tie = riggedAndSettled({
      top: ['5S', 'TH', '6D', '6C', 'KD', '5H'],
      actions: ['hit'],
    })
    expect(resultText(tie.hands[0])).toBe('Tie')
  })

  it('writes nothing for a hand still in play', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    expect(resultText(game.hands[0])).toBe('')
  })
})

describe('the tally line', () => {
  it('shows hands won, lost and tied', () => {
    expect(tallyText({ won: 3, lost: 2, tied: 1 })).toBe(
      'Won 3 · Lost 2 · Tied 1',
    )
    expect(tallyLabel({ won: 3, lost: 2, tied: 1 })).toBe(
      'Hands won 3, lost 2, tied 1',
    )
  })
})

describe('statusText', () => {
  it('asks for Deal before the first hand', () => {
    expect(statusText(newGame(6, seededRng(1)))).toBe('Press Deal to start.')
  })

  it('names the hand in play, its total and the choices', () => {
    const game = rigged({
      top: ['8S', '9H', '8D', '7C', '3H', 'TS'],
      actions: ['split'],
    })
    expect(statusText(game)).toBe(
      'Hand 1 of 2: 11. Dealer shows 9. Hit or stand?',
    )
  })

  it('offers split when the pair can be split', () => {
    const game = rigged({ deal: true, top: ['8S', '9H', '8D', '7C'] })
    expect(statusText(game)).toBe(
      'Your hand: 16. Dealer shows 9. Hit, stand or split?',
    )
  })

  it('names the dealer’s turn', () => {
    const game = rigged({
      top: ['TS', '9H', '8D', '8C'],
      actions: ['stand'],
    })
    expect(statusText(game)).toBe('Dealer plays…')
  })

  it('says how a single hand came out', () => {
    const won = riggedAndSettled({
      top: ['TS', '9H', 'QD', '8C'],
      actions: ['stand'],
    })
    expect(statusText(won)).toBe('You won this hand. Press Deal to play again.')
    const lost = riggedAndSettled({
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(statusText(lost)).toBe(
      'You lost this hand. Press Deal to play again.',
    )
    const tied = riggedAndSettled({
      top: ['5S', 'TH', '6D', '6C', 'KD', '5H'],
      actions: ['hit'],
    })
    expect(statusText(tied)).toBe(
      'You tied this hand. Press Deal to play again.',
    )
  })

  it('counts the hands of a split round', () => {
    const even = riggedAndSettled({
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(statusText(even)).toBe(
      'This round: 1 won, 1 lost. Press Deal to play again.',
    )
  })
})

describe('notes and the shoe counter', () => {
  it('says the dealer checked under an ace', () => {
    const game = rigged({ deal: true, top: ['TS', 'AH', '7D', '5C'] })
    expect(notesText(game)).toBe(
      'The dealer checked for a natural and has none.',
    )
  })

  it('says when the dealer has a natural', () => {
    const game = rigged({ deal: true, top: ['TS', 'KH', '9D', 'AC'] })
    expect(notesText(game)).toBe(
      'The dealer checked the face-down card: a natural.',
    )
  })

  it('counts the cards left in the shoe', () => {
    expect(shoeText(newGame(1, seededRng(1)))).toBe(
      'Cards left in the shoe: 52 of 52',
    )
  })
})
