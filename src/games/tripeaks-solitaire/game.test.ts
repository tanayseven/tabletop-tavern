import { describe, expect, it } from 'vitest'
import { cardFromCode, cardId, numberedDeck } from './cards'
import { CHAIN, chainGame, deckFor, gameFor } from './fixtures'
import {
  dealGame,
  fits,
  fittingRanks,
  fromDeck,
  isFaceUp,
  isValidDeal,
  MAX_DEAL,
  nextDeal,
  play,
  playablePlaces,
  PLACES,
  STOCK_SIZE,
  TABLEAU_SIZE,
  topOfPile,
  turnStock,
  type Game,
  type Outcome,
} from './game'

/** Plays `place` and insists it was accepted. */
function played(game: Game, place: number): Game {
  const outcome = play(game, place)
  expect(outcome.kind).toBe('played')
  return outcome.game
}

function turned(game: Game): Game {
  const outcome = turnStock(game)
  expect(outcome.kind).toBe('turned')
  return outcome.game
}

function faceUpPlaces(game: Game): number[] {
  return game.tableau.flatMap((_, i) => (isFaceUp(game, i) ? [i] : []))
}

/** The pile shows the 7♥; the bottom row starts 8♠ 6♣ 7♠ 9♦ 8♥. */
const SEVENS = {
  tableau: { 18: '8S', 19: '6C', 20: '7S', 21: '9D', 22: '8H' },
  pile: '7H',
}

describe('the layout', () => {
  it('has rows of 3, 6, 9 and 10', () => {
    const rows = [0, 1, 2, 3].map(
      (row) => PLACES.filter((p) => p.row === row).length,
    )
    expect(rows).toEqual([3, 6, 9, 10])
  })

  it('covers every card above the bottom row with the two just below it', () => {
    for (const place of PLACES) {
      if (place.row === 3) {
        expect(place.coveredBy).toEqual([])
        continue
      }
      expect(place.coveredBy).toHaveLength(2)
      const [left, right] = place.coveredBy.map((i) => PLACES[i])
      expect(left.row).toBe(place.row + 1)
      expect(right.row).toBe(place.row + 1)
      expect(left.x).toBe(place.x - 0.5)
      expect(right.x).toBe(place.x + 0.5)
    }
  })
})

describe('dealing', () => {
  it('lays out three peaks with only the bottom row face up, one card on the pile and 23 in the stock', () => {
    const game = dealGame(1, true)
    expect(game.tableau).toHaveLength(TABLEAU_SIZE)
    expect(faceUpPlaces(game)).toEqual([18, 19, 20, 21, 22, 23, 24, 25, 26, 27])
    expect(game.pile).toHaveLength(1)
    expect(game.stock).toHaveLength(STOCK_SIZE)
    expect(game).toMatchObject({
      score: 0,
      run: 0,
      peaksCleared: 0,
      result: 'playing',
    })
  })

  it('gives the same layout for the same deal number', () => {
    expect(dealGame(42, true)).toEqual(dealGame(42, true))
    expect(dealGame(43, true).tableau).not.toEqual(dealGame(42, true).tableau)
  })

  it('deals the same cards for a number on every device and every visit', () => {
    // Pinned, because deal numbers are meant to be shared -- and because the
    // e2e smoke test relies on deal 1 opening with the 7♣ on the 6♥.
    const game = dealGame(1, true)
    expect(cardId(topOfPile(game))).toBe('6H')
    expect(game.tableau.slice(18).map((card) => card && cardId(card))).toEqual([
      '7C',
      '4H',
      '8C',
      '3C',
      '10D',
      '10S',
      '10C',
      '9C',
      '7H',
      '5H',
    ])
  })

  it("doesn't change the cards when the King-and-Ace option changes", () => {
    const on = dealGame(7, true)
    const off = dealGame(7, false)
    expect(off.tableau).toEqual(on.tableau)
    expect(off.pile).toEqual(on.pile)
    expect(off.stock).toEqual(on.stock)
  })

  it('uses each of the 52 cards exactly once in every deal', () => {
    for (let deal = 1; deal <= 200; deal++) {
      const ids = numberedDeck(deal).map(cardId)
      expect(new Set(ids).size).toBe(52)
      const game = dealGame(deal, true)
      const all = [
        ...(game.tableau as NonNullable<(typeof game.tableau)[number]>[]),
        ...game.pile,
        ...game.stock,
      ]
      expect(new Set(all.map(cardId)).size).toBe(52)
    }
  })

  it('refuses a deck that is not the 52 cards once each', () => {
    const deck = deckFor({ pile: 'AS' })
    expect(() => fromDeck(deck.slice(1), true)).toThrow()
    expect(() => fromDeck([deck[1], ...deck.slice(1)], true)).toThrow()
  })

  it('numbers deals from 1, wrapping round after the last', () => {
    expect(isValidDeal(1)).toBe(true)
    expect(isValidDeal(MAX_DEAL)).toBe(true)
    expect(isValidDeal(0)).toBe(false)
    expect(isValidDeal(1.5)).toBe(false)
    expect(isValidDeal(MAX_DEAL + 1)).toBe(false)
    expect(nextDeal(41)).toBe(42)
    expect(nextDeal(MAX_DEAL)).toBe(1)
  })
})

describe('playing onto the pile', () => {
  it('accepts a card one rank higher', () => {
    const game = played(gameFor(SEVENS), 18)
    expect(cardId(topOfPile(game))).toBe('8S')
    expect(game.tableau[18]).toBeNull()
    expect(game).toMatchObject({ score: 1, run: 1 })
  })

  it('accepts a card one rank lower', () => {
    const game = played(gameFor(SEVENS), 19)
    expect(cardId(topOfPile(game))).toBe('6C')
    expect(game).toMatchObject({ score: 1, run: 1 })
  })

  it('accepts a card of the same suit and colour if its rank fits', () => {
    const game = played(gameFor(SEVENS), 22)
    expect(cardId(topOfPile(game))).toBe('8H')
  })

  it('refuses the same rank, or two ranks away, and changes nothing', () => {
    const game = gameFor(SEVENS)
    for (const place of [20, 21]) {
      const outcome = play(game, place)
      expect(outcome).toMatchObject({
        kind: 'refused',
        reason: 'not-adjacent',
      })
      expect(outcome.game).toBe(game)
    }
  })

  it('refuses a face-down card, and a place already played', () => {
    const game = gameFor(SEVENS)
    expect(play(game, 9)).toMatchObject({
      kind: 'refused',
      reason: 'face-down',
    })
    const after = played(game, 18)
    expect(play(after, 18)).toMatchObject({
      kind: 'refused',
      reason: 'face-down',
    })
  })

  it('lists the ranks that fit, wrapping only when King and Ace connect', () => {
    expect(fittingRanks(7, true)).toEqual([6, 8])
    expect(fittingRanks(13, true)).toEqual([12, 1])
    expect(fittingRanks(1, true)).toEqual([13, 2])
    expect(fittingRanks(13, false)).toEqual([12])
    expect(fittingRanks(1, false)).toEqual([2])
  })
})

describe('King and Ace', () => {
  it('lets an Ace go on a King when they connect', () => {
    const game = played(gameFor({ tableau: { 18: 'AS' }, pile: 'KH' }), 18)
    expect(cardId(topOfPile(game))).toBe('AS')
  })

  it('lets a King go on an Ace when they connect', () => {
    const game = played(gameFor({ tableau: { 18: 'KS' }, pile: 'AH' }), 18)
    expect(cardId(topOfPile(game))).toBe('KS')
  })

  it("refuses an Ace on a King with a reason when they don't, and takes a Queen", () => {
    const game = gameFor({
      tableau: { 18: 'AS', 19: 'QC' },
      pile: 'KH',
      connect: false,
    })
    expect(play(game, 18)).toMatchObject({
      kind: 'refused',
      reason: 'king-ace',
    })
    expect(cardId(topOfPile(played(game, 19)))).toBe('QC')
    expect(fits(13, 1, false)).toBe(false)
    expect(fits(1, 13, false)).toBe(false)
  })
})

describe('uncovering', () => {
  /** Fixtures for place 9, covered by 18 and 19, which both fit the pile. */
  const PAIR = {
    tableau: { 18: '8S', 19: '6C', 9: '2D' },
    pile: '7H',
  }

  it('turns a card face up once both cards covering it are gone', () => {
    const game = gameFor({ ...PAIR, tableau: { 18: '8S', 19: '9C', 9: '2D' } })
    const after = played(played(game, 18), 19)
    expect(isFaceUp(after, 9)).toBe(true)
  })

  it('leaves it face down while one of the two remains', () => {
    const after = played(gameFor(PAIR), 18)
    expect(isFaceUp(after, 9)).toBe(false)
    expect(isFaceUp(after, 19)).toBe(true)
  })

  it("turns a peak's tip face up only when both cards under it are gone", () => {
    let game = chainGame()
    // Peak one, all but the tip: 18-21, then 9-11, then 3 and 4.
    for (const place of CHAIN.slice(0, 8)) {
      expect(isFaceUp(game, 0)).toBe(false)
      game = played(game, place)
    }
    expect(game.tableau[3]).toBeNull()
    expect(isFaceUp(game, 0)).toBe(false)
    game = played(game, 4)
    expect(isFaceUp(game, 0)).toBe(true)
  })
})

describe('stock and runs', () => {
  const RUN = {
    tableau: { 18: '8S', 19: '9D', 20: '10C', 21: '6S' },
    pile: '7H',
    stockFirst: ['5H'],
  }

  it('scores each card of a run one more than the last', () => {
    let game = gameFor(RUN)
    const scores: number[] = []
    for (const place of [18, 19, 20]) {
      game = played(game, place)
      scores.push(game.score)
    }
    expect(scores).toEqual([1, 3, 6])
    expect(game.run).toBe(3)
  })

  it('ends the run on a stock turn without changing the score', () => {
    let game = gameFor(RUN)
    game = played(game, 18)
    game = played(game, 19)
    const before = game.score
    game = turned(game)
    expect(cardId(topOfPile(game))).toBe('5H')
    expect(game).toMatchObject({ score: before, run: 0 })
    // The next tableau card starts a fresh run worth 1.
    game = played(game, 21)
    expect(game).toMatchObject({ score: before + 1, run: 1 })
  })

  it('allows a stock turn even when a tableau card would fit', () => {
    const game = gameFor(RUN)
    expect(playablePlaces(game)).toContain(18)
    expect(turnStock(game).kind).toBe('turned')
  })

  it('goes through the stock once; an empty stock cannot be turned', () => {
    let game = gameFor({ pile: 'KD' })
    for (let i = 0; i < STOCK_SIZE; i++) {
      if (game.result !== 'playing') break
      game = turned(game)
    }
    if (game.result === 'playing') {
      expect(turnStock(game)).toMatchObject({
        kind: 'refused',
        reason: 'stock-empty',
      })
    } else {
      expect(turnStock(game)).toMatchObject({ kind: 'refused', reason: 'over' })
    }
    expect(game.stock).toHaveLength(0)
  })
})

describe('peaks and winning', () => {
  it('adds a 15-point bonus for a cleared peak, on top of the run', () => {
    let game = chainGame()
    for (const place of CHAIN.slice(0, 9)) game = played(game, place)
    const outcome = play(game, 0)
    expect(outcome).toMatchObject({ kind: 'played', points: 10, bonus: 15 })
    expect(outcome.game.score).toBe(game.score + 10 + 15)
    expect(outcome.game.peaksCleared).toBe(1)
  })

  it('wins on the third peak, with a 30-point bonus and 5 for each stock card', () => {
    let game = chainGame()
    let last: Outcome | null = null
    for (const place of CHAIN) {
      last = play(game, place)
      expect(last.kind).toBe('played')
      game = last.game
    }
    expect(last).toMatchObject({ kind: 'played', bonus: 30 })
    // 1 + 2 + ... + 28 for the run, 15 + 15 + 30 for the peaks, 23 x 5.
    const run = (28 * 29) / 2
    expect(game).toMatchObject({
      result: 'won',
      peaksCleared: 3,
      stockBonus: 5 * STOCK_SIZE,
      score: run + 60 + 5 * STOCK_SIZE,
    })
    expect(game.tableau.every((card) => card === null)).toBe(true)
  })

  it('allows nothing more once the game is won', () => {
    let game = chainGame()
    for (const place of CHAIN) game = played(game, place)
    expect(turnStock(game)).toMatchObject({ kind: 'refused', reason: 'over' })
    expect(playablePlaces(game)).toEqual([])
  })
})

describe('losing', () => {
  /** Nothing in the bottom row fits a 9; the stock ends on the 9♦. */
  const STUCK = {
    tableau: {
      18: '2C',
      19: '2D',
      20: '2H',
      21: '2S',
      22: '3C',
      23: '3D',
      24: '3H',
      25: '3S',
      26: '4C',
      27: '4D',
    },
    pile: '9C',
    stockLast: ['9D'],
  }

  it('is never over while the stock has cards, even when nothing fits', () => {
    const game = gameFor(STUCK)
    expect(playablePlaces(game)).toEqual([])
    expect(game.result).toBe('playing')
  })

  it('is lost when the stock is empty and nothing fits', () => {
    let game = gameFor(STUCK)
    // Turn every stock card; the last is the 9♦, which nothing fits.
    while (game.stock.length > 1 && game.result === 'playing') {
      game = turned(game)
    }
    // Whatever the earlier turns allowed, the last turn decides it.
    expect(game.result).toBe('playing')
    game = turned(game)
    expect(cardId(topOfPile(game))).toBe('9D')
    expect(game.result).toBe('lost')
    expect(play(game, 18)).toMatchObject({ kind: 'refused', reason: 'over' })
  })

  it('is lost straight after the tableau play that leaves nothing to do', () => {
    // The stock is used up, then the 8♠ goes on the 7♣ and nothing else fits.
    let game = gameFor({
      tableau: { ...STUCK.tableau, 18: '8S' },
      pile: '9C',
      stockLast: ['7C'],
    })
    while (game.stock.length > 0) game = turned(game)
    expect(game.result).toBe('playing')
    game = played(game, 18)
    expect(game.result).toBe('lost')
  })
})

describe('fixtures', () => {
  it('reads card codes and rejects typos', () => {
    expect(cardFromCode('10C')).toEqual({ rank: 10, suit: 3 })
    expect(() => cardFromCode('1X')).toThrow()
  })
})
