import { cardFromCode, cardId, fullPack, type Card } from './cards'
import { PYRAMID_SIZE } from './game'

/**
 * Fixed layouts for the tests -- the same positions the design doc's test
 * cases set up. Only the tests import this module.
 *
 * Positions count from the top of the pyramid, left to right, 0 to 27; the
 * bottom row is 21 to 27.
 */

/**
 * A full pack with some pyramid positions and the first stock cards given;
 * every other place is filled from the unused cards in pack order.
 */
export function fixedPack(
  pyramid: Record<number, string>,
  stockFirst: readonly string[] = [],
): Card[] {
  const used = new Set<string>()
  const take = (code: string) => {
    const card = cardFromCode(code)
    if (used.has(cardId(card))) throw new Error(`Duplicate card: ${code}`)
    used.add(cardId(card))
    return card
  }
  const placed: (Card | null)[] = Array<Card | null>(PYRAMID_SIZE).fill(null)
  for (const [position, code] of Object.entries(pyramid)) {
    placed[Number(position)] = take(code)
  }
  const first = stockFirst.map(take)
  const rest = fullPack().filter((card) => !used.has(cardId(card)))
  const filled = placed.map((card) => card ?? rest.shift()!)
  return [...filled, ...first, ...rest]
}

/** Lists pyramid codes top row first, as an object keyed by position. */
function rows(codes: readonly string[]): Record<number, string> {
  return Object.fromEntries(codes.map((code, i) => [i, code]))
}

/**
 * A layout that can be cleared row by row from the bottom. Bottom row, left
 * to right: A♠ Q♠ 2♠ J♠ 3♥ 10♥ K♣. The stock starts with the 10♦ and J♦.
 */
export const CLEAN_PYRAMID = [
  'KS',
  '6S',
  '7S',
  '5S',
  '8S',
  'KH',
  '3S',
  '10S',
  '4S',
  '9S',
  'AH',
  'QH',
  '2H',
  'JH',
  'KD',
  '4H',
  '9H',
  '5H',
  '8H',
  '6H',
  '7H',
  'AS',
  'QS',
  '2S',
  'JS',
  '3H',
  '10H',
  'KC',
]

export const CLEAN_STOCK = [
  '10D',
  'JD',
  '7C',
  '4D',
  'QC',
  '2C',
  '9D',
  '5C',
  'AD',
  '8C',
  '3D',
  '6C',
  'QD',
  '4C',
  '7D',
  '10C',
  '2D',
  'JC',
  '5D',
  '9C',
  '6D',
  'AC',
  '8D',
  '3C',
]

export const clean = (): Card[] => fixedPack(rows(CLEAN_PYRAMID), CLEAN_STOCK)

/**
 * The clicks that clear CLEAN's pyramid, bottom row first, leaving only the
 * K♠ at the top. Kings go on one click; everything else is pairs.
 */
export const CLEAR_ALL_BUT_TOP = [
  21, 22, 23, 24, 25, 26, 27, 15, 16, 17, 18, 19, 20, 10, 11, 12, 13, 14, 6, 7,
  8, 9, 3, 4, 5, 1, 2,
]

/** Bottom row of Aces and 2s; every Queen, Jack and King buried above. */
const HOPELESS_UPPER = [
  'KS',
  'QS',
  'JS',
  'KH',
  'QH',
  'JH',
  'KD',
  'QD',
  'JD',
  'KC',
  'QC',
  'JC',
  '3S',
  '4S',
  '5S',
  '6S',
  '7S',
  '8S',
  '9S',
  '10S',
  '3H',
]
const HOPELESS_BOTTOM = ['AS', 'AH', 'AD', 'AC', '2S', '2H', '2D']

export const hopeless = (): Card[] =>
  fixedPack(rows([...HOPELESS_UPPER, ...HOPELESS_BOTTOM]))

/**
 * The same, with the J♣ moved to the top of the stock: it can pair with the
 * 2♠ at position 25, and once that pair is gone nothing else ever can.
 */
export const oneHope = (): Card[] =>
  fixedPack(
    rows([
      ...HOPELESS_UPPER.slice(0, 11),
      '2C',
      ...HOPELESS_UPPER.slice(12),
      ...HOPELESS_BOTTOM,
    ]),
    ['JC'],
  )

/** The 9♥ at 15 is covered by the 4♠ at 21 and the K♣ at 22. */
export const covering = (): Card[] =>
  fixedPack({ 15: '9H', 21: '4S', 22: 'KC' })

/** A K♥ on top of the stock. */
export const wasteKing = (): Card[] => fixedPack({}, ['KH'])
