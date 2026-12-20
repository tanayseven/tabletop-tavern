import { describe, expect, it } from 'vitest'
import {
  cardFromCode,
  cardId,
  fullDeck,
  isRed,
  longName,
  sameColour,
  shortName,
} from './cards'

describe('fullDeck', () => {
  it('holds 52 distinct cards, thirteen of each suit, all face down', () => {
    const deck = fullDeck()
    expect(deck).toHaveLength(52)
    expect(new Set(deck.map(cardId)).size).toBe(52)
    for (const suit of [0, 1, 2, 3]) {
      expect(deck.filter((card) => card.suit === suit)).toHaveLength(13)
    }
    expect(deck.every((card) => !card.faceUp)).toBe(true)
  })
})

describe('colours and names', () => {
  it('reads hearts and diamonds as red, spades and clubs as black', () => {
    expect(isRed(cardFromCode('7H'))).toBe(true)
    expect(isRed(cardFromCode('7D'))).toBe(true)
    expect(isRed(cardFromCode('7S'))).toBe(false)
    expect(isRed(cardFromCode('7C'))).toBe(false)
    expect(sameColour(cardFromCode('7H'), cardFromCode('8D'))).toBe(true)
    expect(sameColour(cardFromCode('7H'), cardFromCode('8C'))).toBe(false)
  })

  it('names cards briefly for the status line and fully for screen readers', () => {
    expect(shortName(cardFromCode('10C'))).toBe('10♣')
    expect(longName(cardFromCode('QH'))).toBe('Queen of hearts')
    expect(longName(cardFromCode('AS'))).toBe('Ace of spades')
  })
})

describe('cardFromCode', () => {
  it('reads face-up and face-down codes', () => {
    expect(cardFromCode('QH')).toEqual({ rank: 12, suit: 1, faceUp: true })
    expect(cardFromCode('-10D')).toEqual({ rank: 10, suit: 2, faceUp: false })
  })

  it('refuses a code that names no card', () => {
    expect(() => cardFromCode('1X')).toThrow()
  })
})
