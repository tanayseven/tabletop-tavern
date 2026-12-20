import { describe, expect, it } from 'vitest'
import {
  cardCode,
  handTotal,
  isTwoCardTwentyOne,
  longName,
  packs,
  parseCard,
  shortName,
  totalText,
} from './cards'
import { seeded } from './fixtures'
import { shuffle } from '../shared/random'

const hand = (...codes: string[]) => codes.map(parseCard)

describe('handTotal', () => {
  it('counts number cards at face value and picture cards as ten', () => {
    expect(handTotal(hand('KS', '7D'))).toEqual({ total: 17, soft: false })
    expect(handTotal(hand('JH', 'QC', '2D'))).toEqual({
      total: 22,
      soft: false,
    })
  })

  it('counts an ace as 11 while that keeps the hand at 21 or under', () => {
    expect(handTotal(hand('AS', '6D'))).toEqual({ total: 17, soft: true })
  })

  it('drops the ace to 1 rather than bust: soft 17 plus a 9 is 16', () => {
    expect(handTotal(hand('AS', '6D', '9S'))).toEqual({
      total: 16,
      soft: false,
    })
  })

  it('makes two aces a soft 12 -- only one ace ever counts 11', () => {
    expect(handTotal(hand('AS', 'AD'))).toEqual({ total: 12, soft: true })
    expect(handTotal(hand('AS', 'AD', 'AH', 'AC'))).toEqual({
      total: 14,
      soft: true,
    })
  })

  it('treats an empty hand as zero', () => {
    expect(handTotal([])).toEqual({ total: 0, soft: false })
  })
})

describe('totalText', () => {
  it('reads soft, hard and bust totals', () => {
    expect(totalText(hand('AS', '6D'))).toBe('Soft 17')
    expect(totalText(hand('TS', '6D'))).toBe('16')
    expect(totalText(hand('TS', '6D', 'KC'))).toBe('Bust (26)')
  })
})

describe('isTwoCardTwentyOne', () => {
  it('is an ace and any ten-value card as the first two cards', () => {
    for (const ten of ['TS', 'JS', 'QS', 'KS']) {
      expect(isTwoCardTwentyOne(hand('AH', ten))).toBe(true)
    }
  })

  it('is not a 21 made from three cards', () => {
    expect(isTwoCardTwentyOne(hand('7H', '7S', '7D'))).toBe(false)
  })
})

describe('names', () => {
  it('gives a short corner index and a spoken name', () => {
    expect(shortName(parseCard('TH'))).toBe('10♥')
    expect(longName(parseCard('QH'))).toBe('Queen of hearts')
    expect(longName(parseCard('AS'))).toBe('Ace of spades')
  })

  it('round-trips fixture codes', () => {
    for (const card of packs(1)) expect(parseCard(cardCode(card))).toEqual(card)
  })

  it('rejects a code that is not a card', () => {
    expect(() => parseCard('1S')).toThrow()
    expect(() => parseCard('KX')).toThrow()
  })
})

describe('packs and shuffle', () => {
  it('builds 52 distinct cards a deck', () => {
    const one = packs(1)
    expect(one).toHaveLength(52)
    expect(new Set(one.map(cardCode)).size).toBe(52)
    expect(packs(6)).toHaveLength(312)
  })

  it('shuffles a copy, keeping every card', () => {
    const cards = packs(2)
    const shuffled = shuffle(cards, seeded(3))
    expect(shuffled).not.toEqual(cards)
    expect(shuffled.map(cardCode).sort()).toEqual(cards.map(cardCode).sort())
    expect(cards).toEqual(packs(2))
  })

  it('shuffles the same way for the same seed', () => {
    expect(shuffle(packs(1), seeded(9))).toEqual(shuffle(packs(1), seeded(9)))
  })
})
