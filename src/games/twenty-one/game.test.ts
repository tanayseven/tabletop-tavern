import { describe, expect, it } from 'vitest'
import { handTotal } from './cards'
import { codes, rigged, riggedAndSettled } from './fixtures'
import {
  addToTally,
  canDeal,
  deal,
  dealerStep,
  EMPTY_TALLY,
  hit,
  legalActions,
  newGame,
  playOutDealer,
  roundTally,
  split,
  stand,
  type Game,
} from './game'
import { seededRng } from '../shared/random'

/**
 * Every rules case in the Testing section of docs/twenty-one.html, with the
 * shoe rigged the same way as the doc's own test-case buttons.
 */

const rng = seededRng(1)

/** An action, then the dealer's turn played out if it has begun. */
function then(game: Game, action: (g: Game, r: typeof rng) => Game): Game {
  return playOutDealer(action(game, rng), rng)
}

function cardCount(game: Game): number {
  return (
    game.shoe.length +
    game.discards.length +
    game.dealer.length +
    game.hands.reduce((n, hand) => n + hand.cards.length, 0)
  )
}

describe('newGame', () => {
  it('starts ready to deal, with an empty tally and a full shoe', () => {
    const game = newGame(6, rng)
    expect(game.phase).toBe('ready')
    expect(game.tally).toEqual({ won: 0, lost: 0, tied: 0 })
    expect(canDeal(game)).toBe(true)
    expect(game.shoe).toHaveLength(312)
    expect(newGame(1, rng).shoe).toHaveLength(52)
  })

  it('has nothing to stake: a game holds no chips, bet or payout', () => {
    const keys = Object.keys(
      rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] }),
    )
    for (const word of ['chips', 'bet', 'net', 'stake', 'payout']) {
      expect(keys).not.toContain(word)
    }
  })
})

describe('dealing and card values', () => {
  it('deals player, dealer, player, dealer with the hole card face down', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    expect(codes(game.hands[0].cards)).toEqual(['TS', '7D'])
    expect(codes(game.dealer)).toEqual(['9H', '8C'])
    expect(game.holeHidden).toBe(true)
    expect(game.phase).toBe('player')
  })

  it('deals only between rounds', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    expect(canDeal(game)).toBe(false)
    expect(deal(game, rng)).toBe(game)
    expect(canDeal(then(game, stand))).toBe(true)
  })
})

describe('hit and stand', () => {
  it('hit adds one card and it stays the player’s turn', () => {
    const game = rigged({ deal: true, top: ['2S', '9H', '3D', '7C', '4H'] })
    const next = hit(game, rng)
    expect(codes(next.hands[0].cards)).toEqual(['2S', '3D', '4H'])
    expect(handTotal(next.hands[0].cards).total).toBe(9)
    expect(next.phase).toBe('player')
  })

  it('a soft hand takes a card without busting', () => {
    const game = rigged({ deal: true, top: ['AS', '9H', '6D', '7C', '9S'] })
    const next = hit(game, rng)
    expect(handTotal(next.hands[0].cards)).toEqual({ total: 16, soft: false })
    expect(legalActions(next).hit).toBe(true)
  })

  it('going over 21 busts and loses at once; the dealer does not draw', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '6D', '8C', 'KC'] })
    const bust = hit(game, rng)
    expect(bust.hands[0].result).toBe('bust')

    const settled = playOutDealer(bust, rng)
    expect(codes(settled.dealer)).toEqual(['9H', '8C'])
    expect(settled.holeHidden).toBe(false)
    expect(settled.tally).toEqual({ won: 0, lost: 1, tied: 0 })
  })

  it('reaching exactly 21 stands automatically', () => {
    const game = rigged({ deal: true, top: ['5S', '9H', '6D', '8C', 'KH'] })
    const next = hit(game, rng)
    expect(next.phase).toBe('dealer')
    const settled = playOutDealer(next, rng)
    expect(settled.hands[0].result).toBe('win')
  })

  it('stand ends the hand and the dealer plays', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '8D', '8C'] })
    const next = stand(game, rng)
    expect(next.phase).toBe('dealer')
    const settled = playOutDealer(next, rng)
    expect(codes(settled.dealer)).toEqual(['9H', '8C'])
    expect(settled.hands[0].result).toBe('win')
  })

  it('offers only hit, stand and split', () => {
    const game = rigged({ deal: true, top: ['8S', '9H', '8D', '7C'] })
    expect(legalActions(game)).toEqual({ hit: true, stand: true, split: true })
  })
})

describe('splitting', () => {
  const pair = ['8S', '9H', '8D', '7C', '3H', 'TS', '2C']

  it('splits a pair into two hands', () => {
    const game = rigged({ top: pair, actions: ['split'] })
    expect(game.hands).toHaveLength(2)
    expect(codes(game.hands[0].cards)).toEqual(['8S', '3H'])
    expect(codes(game.hands[1].cards)).toEqual(['8D'])
    expect(game.active).toBe(0)
  })

  it('plays split hands left to right, dealing the right one only on its turn', () => {
    const game = rigged({ top: pair, actions: ['split', 'stand'] })
    expect(game.active).toBe(1)
    expect(codes(game.hands[1].cards)).toEqual(['8D', 'TS'])
  })

  it('gives split aces one card each and no more', () => {
    const game = rigged({
      top: ['AS', '9H', 'AD', '7C', 'KH', '5S', '9C'],
      actions: ['split'],
    })
    expect(game.phase).toBe('dealer')
    expect(game.hands.every((h) => h.cards.length === 2 && h.done)).toBe(true)

    const settled = playOutDealer(game, rng)
    expect(handTotal(settled.dealer).total).toBe(25)
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'win'])
  })

  it('treats a two-card 21 after a split as an ordinary 21, not a natural', () => {
    const settled = riggedAndSettled({
      top: ['AS', '9H', 'AD', '7C', 'KH', '5S', '2C'],
      actions: ['split'],
    })
    // Had it been a natural the round would have ended before the dealer drew.
    expect(handTotal(settled.dealer).total).toBe(18)
    expect(settled.hands[0].result).toBe('win')
    expect(settled.hands[1].result).toBe('lose')
  })

  it('does not let split aces split again', () => {
    const game = rigged({
      top: ['AS', '9H', 'AD', '7C', 'AH', '5S'],
      actions: ['split'],
    })
    expect(game.phase).toBe('dealer')
    expect(codes(game.hands[0].cards)).toEqual(['AS', 'AH'])
  })

  it('re-splits up to four hands and no further', () => {
    const top = ['8S', '9H', '8D', '7C', '8H', '8C', '8S']
    const game = rigged({ top, actions: ['split', 'split'] })
    expect(game.hands).toHaveLength(3)
    expect(legalActions(game).split).toBe(true)

    const four = split(game, rng)
    expect(four.hands).toHaveLength(4)
    expect(four.hands[0].cards[0].rank).toBe(four.hands[0].cards[1].rank)
    expect(legalActions(four).split).toBe(false)
  })

  it('splits only two cards of the same rank', () => {
    const game = rigged({ deal: true, top: ['KS', '9H', 'QD', '7C'] })
    expect(legalActions(game).split).toBe(false)
    expect(split(game, rng)).toBe(game)
  })

  it('splits only the first two cards', () => {
    const game = rigged({
      top: ['2S', '9H', '2D', '8C', '3H'],
      actions: ['hit'],
    })
    expect(legalActions(game).split).toBe(false)
  })
})

describe("the dealer's play", () => {
  it('draws on 16 or less', () => {
    const settled = riggedAndSettled({
      top: ['TS', '6H', '9D', 'TC', '4D'],
      actions: ['stand'],
    })
    expect(codes(settled.dealer)).toEqual(['6H', 'TC', '4D'])
    expect(settled.hands[0].result).toBe('lose')
  })

  it('stands on soft 17', () => {
    const settled = riggedAndSettled({
      top: ['TS', 'AH', '8D', '6C', '5S'],
      actions: ['stand'],
    })
    expect(codes(settled.dealer)).toEqual(['AH', '6C'])
    expect(settled.hands[0].result).toBe('win')
  })

  it('busting wins every hand still standing', () => {
    const settled = riggedAndSettled({
      top: ['8S', '6H', '8D', 'TC', '4H', '9S', 'KD'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(handTotal(settled.dealer).total).toBe(26)
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'win'])
  })

  it('draws nothing when every hand has bust', () => {
    const settled = riggedAndSettled({
      top: ['TS', '6H', '6D', '5C', 'KC', '9S'],
      actions: ['hit'],
    })
    expect(codes(settled.dealer)).toEqual(['6H', '5C'])
  })

  it('turns a soft hand hard rather than bust, and keeps drawing', () => {
    const settled = riggedAndSettled({
      top: ['TS', 'AH', '7D', '5C', '9S', '3D'],
      actions: ['stand'],
    })
    expect(codes(settled.dealer)).toEqual(['AH', '5C', '9S', '3D'])
    expect(handTotal(settled.dealer).total).toBe(18)
    expect(settled.hands[0].result).toBe('lose')
  })

  it('reveals the hole card as its own step before drawing', () => {
    const game = rigged({
      top: ['TS', '6H', '9D', 'TC', '4D'],
      actions: ['stand'],
    })
    const revealed = dealerStep(game, rng)
    expect(revealed.holeHidden).toBe(false)
    expect(revealed.dealer).toHaveLength(2)
    const drawn = dealerStep(revealed, rng)
    expect(drawn.dealer).toHaveLength(3)
  })

  it('does nothing outside the dealer’s turn', () => {
    const game = newGame(6, rng)
    expect(dealerStep(game, rng)).toBe(game)
  })
})

describe("naturals and the dealer's check", () => {
  it('wins a natural straight away', () => {
    const game = rigged({ deal: true, top: ['AS', '9H', 'KD', '7C'] })
    expect(game.phase).toBe('ready')
    expect(game.hands[0].result).toBe('win')
    expect(game.dealer).toHaveLength(2)
    expect(game.holeHidden).toBe(false)
    expect(game.tally).toEqual({ won: 1, lost: 0, tied: 0 })
  })

  it('ties a natural against a dealer natural', () => {
    const game = rigged({ deal: true, top: ['AS', 'AH', 'KD', 'QC'] })
    expect(game.hands[0].result).toBe('push')
    expect(game.notes).toContain('dealer-natural')
    expect(game.tally).toEqual({ won: 0, lost: 0, tied: 1 })
  })

  it('ends the round on a dealer natural before the player acts', () => {
    const game = rigged({ deal: true, top: ['TS', 'KH', '9D', 'AC'] })
    expect(game.phase).toBe('ready')
    expect(game.hands[0].result).toBe('lose')
    expect(game.holeHidden).toBe(false)
    expect(game.tally).toEqual({ won: 0, lost: 1, tied: 0 })
  })

  it('checks under an ace and carries on when there is no natural', () => {
    const game = rigged({
      deal: true,
      top: ['TS', 'AH', '7D', '5C', '9S', 'KC'],
    })
    expect(game.notes).toEqual(['dealer-checked'])
    expect(game.phase).toBe('player')
    const settled = then(game, stand)
    expect(handTotal(settled.dealer).total).toBe(25)
    expect(settled.hands[0].result).toBe('win')
  })

  it('checks under a ten-value card, then wins your natural at once', () => {
    const game = rigged({ deal: true, top: ['AS', 'QH', 'KD', '7C'] })
    expect(game.notes).toEqual(['dealer-checked'])
    expect(game.phase).toBe('ready')
    expect(game.hands[0].result).toBe('win')
    expect(game.dealer).toHaveLength(2)
  })

  it('does not check under a low upcard', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    expect(game.notes).toEqual([])
  })
})

describe('settling the round', () => {
  it('wins on a higher total', () => {
    const settled = riggedAndSettled({
      top: ['TS', '9H', 'QD', '8C'],
      actions: ['stand'],
    })
    expect(settled.hands[0].result).toBe('win')
  })

  it('loses on a lower total', () => {
    const settled = riggedAndSettled({
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(settled.hands[0].result).toBe('lose')
  })

  it('ties equal totals, including 21 against 21', () => {
    const settled = riggedAndSettled({
      top: ['5S', 'TH', '6D', '6C', 'KD', '5H'],
      actions: ['hit'],
    })
    expect(handTotal(settled.dealer).total).toBe(21)
    expect(settled.hands[0].result).toBe('push')
  })

  it('settles split hands one by one', () => {
    const settled = riggedAndSettled({
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'lose'])
  })
})

describe('the tally', () => {
  it('counts each hand once, as won, lost or tied', () => {
    const won = riggedAndSettled({
      top: ['TS', '9H', 'QD', '8C'],
      actions: ['stand'],
    })
    expect(won.tally).toEqual({ won: 1, lost: 0, tied: 0 })
    const tied = riggedAndSettled({
      top: ['5S', 'TH', '6D', '6C', 'KD', '5H'],
      actions: ['hit'],
    })
    expect(tied.tally).toEqual({ won: 0, lost: 0, tied: 1 })
  })

  it('counts both hands of a split', () => {
    const settled = riggedAndSettled({
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(settled.tally).toEqual({ won: 1, lost: 1, tied: 0 })
    expect(roundTally(settled)).toEqual({ won: 1, lost: 1, tied: 0 })
  })

  it('counts a bust split hand as lost alongside a winning one', () => {
    const settled = riggedAndSettled({
      top: ['8S', '6H', '8D', 'TC', '5H', 'KS', 'TD', '9S'],
      actions: ['split', 'stand', 'hit'],
    })
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'bust'])
    expect(settled.tally).toEqual({ won: 1, lost: 1, tied: 0 })
  })

  it('adds up across rounds and only when a round settles', () => {
    const start = { won: 2, lost: 3, tied: 1 }
    const game = rigged({
      tally: start,
      deal: true,
      top: ['TS', '9H', 'QD', '8C'],
    })
    expect(game.tally).toEqual(start)
    const settled = then(game, stand)
    expect(settled.tally).toEqual({ won: 3, lost: 3, tied: 1 })
  })

  it('ignores hands still undecided', () => {
    const game = rigged({ deal: true, top: ['TS', '9H', '7D', '8C'] })
    expect(addToTally(EMPTY_TALLY, game.hands)).toEqual(EMPTY_TALLY)
  })
})

describe('the shoe and shuffling', () => {
  it('reshuffles before a hand once three quarters are used', () => {
    let game = newGame(1, seededRng(11))
    const r = seededRng(11)
    while (game.shoe.length >= 13) {
      game = deal(game, r)
      while (game.phase === 'player') game = stand(game, r)
      game = playOutDealer(game, r)
      expect(game.notes).not.toContain('reshuffled')
    }
    game = deal(game, r)
    expect(game.notes).toContain('reshuffled')
    expect(game.discards).toEqual([])
    expect(game.shoe).toHaveLength(48)
  })

  it('refills from the discards when the shoe runs out mid-hand', () => {
    const stack = [
      ...['2S', '2H', '2D', '2C', '3S', '3H', '3D', '3C'],
      ...['AS', 'AH', 'AD', 'AC', '4H'],
    ]
    const game = rigged({
      decks: 1,
      stack,
      actions: ['hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit'],
    })
    expect(handTotal(game.hands[0].cards).total).toBe(20)
    expect(game.shoe).toHaveLength(1)

    const settled = then(game, stand)
    expect(settled.notes).toContain('shoe-refilled')
    expect(handTotal(settled.dealer).total).toBeGreaterThanOrEqual(17)

    // None of the cards in play came back round.
    const inPlay = codes([...settled.hands[0].cards, ...settled.dealer])
    expect(new Set(inPlay).size).toBe(inPlay.length)
    expect(cardCount(settled)).toBe(52)
  })

  it('opens a fresh pack if even the discards are empty', () => {
    const game = rigged({ deal: true, top: ['2S', '2H', '2D', '2C'] })
    const next = hit({ ...game, shoe: [], discards: [] }, rng)
    expect(next.notes).toContain('fresh-pack')
    expect(next.hands[0].cards).toHaveLength(3)
    expect(next.shoe).toHaveLength(51)
  })

  it('never loses or duplicates a card over many rounds', () => {
    const r = seededRng(5)
    let game = newGame(2, r)
    for (let round = 0; round < 200; round++) {
      game = deal(game, r)
      while (game.phase === 'player') game = stand(game, r)
      game = playOutDealer(game, r)
      expect(cardCount(game)).toBe(104)
    }
  })
})

describe('whole sessions', () => {
  /** A random but legal player, so every path through the rules gets walked. */
  function playSession(seed: number, decks: 1 | 2 | 6): Game {
    const r = seededRng(seed)
    let game = newGame(decks, r)
    let hands = 0
    for (let round = 0; round < 300; round++) {
      game = deal(game, r)
      for (let moves = 0; game.phase === 'player'; moves++) {
        expect(moves).toBeLessThan(40)
        const legal = legalActions(game)
        const options = (['hit', 'stand', 'split'] as const).filter(
          (a) => legal[a],
        )
        const choice = options[Math.floor(r() * options.length)]
        const before = game
        game = { hit, stand, split }[choice](game, r)
        expect(game).not.toBe(before)
      }
      game = playOutDealer(game, r)
      expect(game.phase).toBe('ready')
      expect(game.hands.every((h) => h.result !== null)).toBe(true)
      hands += game.hands.length
      const { won, lost, tied } = game.tally
      expect(won + lost + tied).toBe(hands)
    }
    return game
  }

  it.each([
    [1, 1],
    [2, 2],
    [3, 6],
    [4, 6],
  ] as const)('session %i with %i decks always settles legally', (seed, d) => {
    playSession(seed, d)
  })

  it('does not change the game it was given', () => {
    const game = rigged({ deal: true, top: ['8S', '9H', '8D', '7C'] })
    const snapshot = JSON.stringify(game)
    split(game, rng)
    hit(game, rng)
    stand(game, rng)
    expect(JSON.stringify(game)).toBe(snapshot)
  })

  it('is reproducible for a given seed', () => {
    const a = deal(newGame(6, seededRng(7)), seededRng(8))
    const b = deal(newGame(6, seededRng(7)), seededRng(8))
    expect(a).toEqual(b)
  })
})
