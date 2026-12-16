import { describe, expect, it } from 'vitest'
import {
  cardFromCode,
  codeOf,
  longName,
  shortName,
  shuffle,
  spiderDeck,
  suitsFor,
  withArticle,
} from './cards'

describe('spiderDeck', () => {
  it.each([1, 2, 4] as const)(
    'has 104 face-down cards with unique ids for %i suit(s)',
    (count) => {
      const deck = spiderDeck(count)
      expect(deck).toHaveLength(104)
      expect(new Set(deck.map((card) => card.id)).size).toBe(104)
      expect(deck.every((card) => !card.faceUp)).toBe(true)
    },
  )

  it.each([1, 2, 4] as const)(
    'makes eight full runs of Ace to King for %i suit(s)',
    (count) => {
      const deck = spiderDeck(count)
      for (let rank = 1; rank <= 13; rank++) {
        expect(deck.filter((card) => card.rank === rank)).toHaveLength(8)
      }
      for (const suit of suitsFor(count)) {
        expect(deck.filter((card) => card.suit === suit)).toHaveLength(
          104 / count,
        )
      }
    },
  )

  it('draws one suit from spades, two from spades and hearts', () => {
    expect(suitsFor(1)).toEqual([0])
    expect(suitsFor(2)).toEqual([0, 1])
    expect(suitsFor(4)).toEqual([0, 1, 2, 3])
  })
})

describe('shuffle', () => {
  it('keeps every item and leaves the input alone', () => {
    const items = [1, 2, 3, 4, 5]
    const shuffled = shuffle(items, () => 0)
    expect([...shuffled].sort()).toEqual(items)
    expect(items).toEqual([1, 2, 3, 4, 5])
  })
})

describe('names', () => {
  it('names cards for the corner and for a screen reader', () => {
    const card = cardFromCode('QH')
    expect(shortName(card)).toBe('Q♥')
    expect(longName(card)).toBe('Queen of hearts')
  })

  it('picks the right article', () => {
    expect(withArticle(1)).toBe('an Ace')
    expect(withArticle(8)).toBe('an 8')
    expect(withArticle(5)).toBe('a 5')
    expect(withArticle(13)).toBe('a King')
  })
})

describe('fixture codes', () => {
  it('round-trips face-up and face-down cards', () => {
    for (const code of ['AS', '-10C', 'KD', '-7H']) {
      expect(codeOf(cardFromCode(code))).toBe(code)
    }
  })

  it('throws on a typo', () => {
    expect(() => cardFromCode('1S')).toThrow()
    expect(() => cardFromCode('KX')).toThrow()
  })
})
