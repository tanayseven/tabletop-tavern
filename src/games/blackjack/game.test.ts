import { describe, expect, it } from 'vitest'
import { handTotal } from './cards'
import { codes, rigged, riggedAndSettled, seeded } from './fixtures'
import {
  addChips,
  canAddChips,
  canDeal,
  canLeave,
  clearBet,
  deal,
  dealerStep,
  double,
  hit,
  leave,
  legalActions,
  newGame,
  playOutDealer,
  restart,
  roundNet,
  split,
  stand,
  START_CHIPS,
  type Game,
} from './game'

/**
 * Every rules case in the Testing section of docs/blackjack.html, with the
 * shoe rigged the same way as the doc's own test-case buttons.
 */

const rng = seeded(1)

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
  it('starts betting with 1,000 chips, a bet of 10 and a full shoe', () => {
    const game = newGame(6, rng)
    expect(game.chips).toBe(START_CHIPS)
    expect(game.bet).toBe(10)
    expect(game.phase).toBe('betting')
    expect(game.shoe).toHaveLength(312)
    expect(newGame(1, rng).shoe).toHaveLength(52)
  })
})

describe('dealing and card values', () => {
  it('deals player, dealer, player, dealer with the hole card face down', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    expect(codes(game.hands[0].cards)).toEqual(['TS', '7D'])
    expect(codes(game.dealer)).toEqual(['9H', '8C'])
    expect(game.holeHidden).toBe(true)
    expect(game.phase).toBe('player')
    expect(game.chips).toBe(900)
  })

  it('takes the bet from the stack on Deal', () => {
    const game = rigged({ deal: true, bet: 70, top: ['TS', '9H', '7D', '8C'] })
    expect(game.chips).toBe(930)
    expect(game.hands[0].bet).toBe(70)
  })
})

describe('hit, stand and double down', () => {
  it('hit adds one card and it stays the player’s turn', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['2S', '9H', '3D', '7C', '4H'],
    })
    const next = hit(game, rng)
    expect(codes(next.hands[0].cards)).toEqual(['2S', '3D', '4H'])
    expect(handTotal(next.hands[0].cards).total).toBe(9)
    expect(next.phase).toBe('player')
  })

  it('a soft hand takes a card without busting', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['AS', '9H', '6D', '7C', '9S'],
    })
    const next = hit(game, rng)
    expect(handTotal(next.hands[0].cards)).toEqual({ total: 16, soft: false })
    expect(legalActions(next).hit).toBe(true)
  })

  it('going over 21 busts and loses at once; the dealer does not draw', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['TS', '9H', '6D', '8C', 'KC'],
    })
    const bust = hit(game, rng)
    expect(bust.hands[0].result).toBe('bust')
    expect(bust.hands[0].net).toBe(-100)

    const settled = playOutDealer(bust, rng)
    expect(codes(settled.dealer)).toEqual(['9H', '8C'])
    expect(settled.holeHidden).toBe(false)
    expect(settled.chips).toBe(900)
  })

  it('reaching exactly 21 stands automatically', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['5S', '9H', '6D', '8C', 'KH'],
    })
    const next = hit(game, rng)
    expect(next.phase).toBe('dealer')
    const settled = playOutDealer(next, rng)
    expect(settled.hands[0].result).toBe('win')
    expect(settled.chips).toBe(1100)
  })

  it('stand ends the hand and the dealer plays', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '8D', '8C'] })
    const next = stand(game, rng)
    expect(next.phase).toBe('dealer')
    const settled = playOutDealer(next, rng)
    expect(codes(settled.dealer)).toEqual(['9H', '8C'])
    expect(settled.hands[0].result).toBe('win')
    expect(settled.chips).toBe(1100)
  })

  it('double down doubles the bet and deals exactly one card', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['6S', '9H', '5D', '7C', '9D', 'TC'],
    })
    const doubled = double(game, rng)
    expect(doubled.chips).toBe(800)
    expect(doubled.hands[0].bet).toBe(200)
    expect(doubled.hands[0].cards).toHaveLength(3)
    expect(doubled.phase).toBe('dealer')

    const settled = playOutDealer(doubled, rng)
    expect(handTotal(settled.dealer).total).toBe(26)
    expect(settled.hands[0].net).toBe(200)
    expect(settled.chips).toBe(1200)
  })

  it('double down is only offered on the first two cards', () => {
    const game = rigged({
      bet: 100,
      top: ['2S', '9H', '3D', '8C', '4H'],
      actions: ['hit'],
    })
    expect(game.hands[0].cards).toHaveLength(3)
    expect(legalActions(game).double).toBe(false)
    expect(double(game, rng)).toBe(game)
  })

  it('double down needs enough chips to match the bet', () => {
    const game = rigged({
      deal: true,
      chips: 150,
      bet: 100,
      top: ['6S', '9H', '5D', '7C'],
    })
    expect(game.chips).toBe(50)
    expect(legalActions(game)).toEqual({
      hit: true,
      stand: true,
      double: false,
      split: false,
    })
  })
})

describe('splitting', () => {
  const pair = ['8S', '9H', '8D', '7C', '3H', 'TS', '2C']

  it('splits a pair into two hands, each with the original bet', () => {
    const game = rigged({ bet: 100, top: pair, actions: ['split'] })
    expect(game.hands).toHaveLength(2)
    expect(game.hands.map((h) => h.bet)).toEqual([100, 100])
    expect(game.chips).toBe(800)
    expect(codes(game.hands[0].cards)).toEqual(['8S', '3H'])
    expect(codes(game.hands[1].cards)).toEqual(['8D'])
    expect(game.active).toBe(0)
  })

  it('plays split hands left to right, dealing the right one only on its turn', () => {
    const game = rigged({ bet: 100, top: pair, actions: ['split', 'stand'] })
    expect(game.active).toBe(1)
    expect(codes(game.hands[1].cards)).toEqual(['8D', 'TS'])
  })

  it('allows doubling after a split', () => {
    const game = rigged({ bet: 100, top: pair, actions: ['split', 'double'] })
    expect(game.hands[0].bet).toBe(200)
    expect(handTotal(game.hands[0].cards).total).toBe(21)
    expect(game.hands[0].done).toBe(true)
    expect(codes(game.hands[1].cards)).toEqual(['8D', '2C'])
    expect(game.active).toBe(1)
    expect(game.chips).toBe(700)
  })

  it('gives split aces one card each and no more', () => {
    const game = rigged({
      bet: 100,
      top: ['AS', '9H', 'AD', '7C', 'KH', '5S', '9C'],
      actions: ['split'],
    })
    expect(game.phase).toBe('dealer')
    expect(game.hands.every((h) => h.cards.length === 2 && h.done)).toBe(true)

    const settled = playOutDealer(game, rng)
    expect(handTotal(settled.dealer).total).toBe(25)
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'win'])
    expect(settled.chips).toBe(1200)
  })

  it('pays a two-card 21 after a split even money, not 3 to 2', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['AS', '9H', 'AD', '7C', 'KH', '5S', '2C'],
      actions: ['split'],
    })
    expect(handTotal(settled.dealer).total).toBe(18)
    expect(settled.hands[0].result).toBe('win')
    expect(settled.hands[0].net).toBe(100)
    expect(settled.hands[1].result).toBe('lose')
    expect(settled.chips).toBe(1000)
  })

  it('does not let split aces split again', () => {
    const game = rigged({
      bet: 100,
      top: ['AS', '9H', 'AD', '7C', 'AH', '5S'],
      actions: ['split'],
    })
    expect(game.phase).toBe('dealer')
    expect(codes(game.hands[0].cards)).toEqual(['AS', 'AH'])
  })

  it('re-splits up to four hands and no further', () => {
    const top = ['8S', '9H', '8D', '7C', '8H', '8C', '8S']
    const game = rigged({ bet: 100, top, actions: ['split', 'split'] })
    expect(game.hands).toHaveLength(3)
    expect(legalActions(game).split).toBe(true)

    const four = split(game, rng)
    expect(four.hands).toHaveLength(4)
    expect(four.hands.every((h) => h.bet === 100)).toBe(true)
    expect(four.chips).toBe(600)
    expect(four.hands[0].cards[0].rank).toBe(four.hands[0].cards[1].rank)
    expect(legalActions(four).split).toBe(false)
  })

  it('splits only two cards of the same rank', () => {
    const game = rigged({ deal: true, bet: 100, top: ['KS', '9H', 'QD', '7C'] })
    expect(legalActions(game).split).toBe(false)
    expect(split(game, rng)).toBe(game)
  })

  it('needs chips for the second bet', () => {
    const game = rigged({
      deal: true,
      chips: 150,
      bet: 100,
      top: ['8S', '9H', '8D', '7C'],
    })
    expect(legalActions(game).split).toBe(false)
  })
})

describe("the dealer's play", () => {
  it('draws on 16 or less', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['TS', '6H', '9D', 'TC', '4D'],
      actions: ['stand'],
    })
    expect(codes(settled.dealer)).toEqual(['6H', 'TC', '4D'])
    expect(settled.hands[0].result).toBe('lose')
    expect(settled.chips).toBe(900)
  })

  it('stands on soft 17', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['TS', 'AH', '8D', '6C', '5S'],
      actions: ['stand'],
    })
    expect(codes(settled.dealer)).toEqual(['AH', '6C'])
    expect(settled.chips).toBe(1100)
  })

  it('busting pays every hand still standing', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['8S', '6H', '8D', 'TC', '4H', '9S', 'KD'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(handTotal(settled.dealer).total).toBe(26)
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'win'])
    expect(settled.chips).toBe(1200)
  })

  it('draws nothing when every hand has bust', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['TS', '6H', '6D', '5C', 'KC', '9S'],
      actions: ['hit'],
    })
    expect(codes(settled.dealer)).toEqual(['6H', '5C'])
    expect(settled.chips).toBe(900)
  })

  it('turns a soft hand hard rather than bust, and keeps drawing', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['TS', 'AH', '7D', '5C', '9S', '3D'],
      actions: ['stand'],
    })
    expect(codes(settled.dealer)).toEqual(['AH', '5C', '9S', '3D'])
    expect(handTotal(settled.dealer).total).toBe(18)
    expect(settled.chips).toBe(900)
  })

  it('reveals the hole card as its own step before drawing', () => {
    const game = rigged({
      bet: 100,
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

describe("blackjacks and the dealer's check", () => {
  it('pays a blackjack 3 to 2 straight away', () => {
    const game = rigged({ deal: true, bet: 100, top: ['AS', '9H', 'KD', '7C'] })
    expect(game.phase).toBe('betting')
    expect(game.hands[0].result).toBe('blackjack')
    expect(game.hands[0].net).toBe(150)
    expect(game.dealer).toHaveLength(2)
    expect(game.holeHidden).toBe(false)
    expect(game.chips).toBe(1150)
  })

  it('pushes a blackjack against a dealer blackjack', () => {
    const game = rigged({ deal: true, bet: 100, top: ['AS', 'AH', 'KD', 'QC'] })
    expect(game.hands[0].result).toBe('push')
    expect(game.notes).toContain('dealer-blackjack')
    expect(game.chips).toBe(1000)
  })

  it('ends the round on a dealer blackjack before the player acts', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', 'KH', '9D', 'AC'] })
    expect(game.phase).toBe('betting')
    expect(game.hands[0].result).toBe('lose')
    expect(game.holeHidden).toBe(false)
    expect(game.chips).toBe(900)
  })

  it('checks under an ace and carries on when there is no blackjack', () => {
    const game = rigged({
      deal: true,
      bet: 100,
      top: ['TS', 'AH', '7D', '5C', '9S', 'KC'],
    })
    expect(game.notes).toEqual(['dealer-checked'])
    expect(game.phase).toBe('player')
    const settled = then(game, stand)
    expect(handTotal(settled.dealer).total).toBe(25)
    expect(settled.chips).toBe(1100)
  })

  it('checks under a ten-value card, then pays your blackjack at once', () => {
    const game = rigged({ deal: true, bet: 100, top: ['AS', 'QH', 'KD', '7C'] })
    expect(game.notes).toEqual(['dealer-checked'])
    expect(game.phase).toBe('betting')
    expect(game.hands[0].result).toBe('blackjack')
    expect(game.dealer).toHaveLength(2)
    expect(game.chips).toBe(1150)
  })

  it('does not check under a low upcard', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    expect(game.notes).toEqual([])
  })
})

describe('settling the round', () => {
  it('pays a higher total even money', () => {
    const settled = riggedAndSettled({
      bet: 50,
      top: ['TS', '9H', 'QD', '8C'],
      actions: ['stand'],
    })
    expect(settled.hands[0]).toMatchObject({ result: 'win', net: 50 })
    expect(settled.chips).toBe(1050)
  })

  it('loses the bet on a lower total', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(settled.hands[0]).toMatchObject({ result: 'lose', net: -100 })
    expect(settled.chips).toBe(900)
  })

  it('pushes equal totals, including 21 against 21', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['5S', 'TH', '6D', '6C', 'KD', '5H'],
      actions: ['hit'],
    })
    expect(handTotal(settled.dealer).total).toBe(21)
    expect(settled.hands[0]).toMatchObject({ result: 'push', net: 0 })
    expect(settled.chips).toBe(1000)
  })

  it('settles split hands one by one', () => {
    const settled = riggedAndSettled({
      bet: 100,
      top: ['8S', '9H', '8D', '8C', 'TS', '5H'],
      actions: ['split', 'stand', 'stand'],
    })
    expect(settled.hands.map((h) => h.result)).toEqual(['win', 'lose'])
    expect(roundNet(settled)).toBe(0)
    expect(settled.chips).toBe(1000)
  })
})

describe('betting and chips', () => {
  it('goes up in tens from 10 to a 500 limit', () => {
    let game = newGame(6, rng)
    let presses = 0
    while (canAddChips(game, 100)) {
      game = addChips(game, 100)
      presses += 1
    }
    expect(presses).toBe(4)
    expect(game.bet).toBe(410)
    game = addChips(game, 50)
    expect(game.bet).toBe(460)
    while (canAddChips(game, 10)) game = addChips(game, 10)
    expect(game.bet).toBe(500)
    expect([10, 50, 100].some((n) => canAddChips(game, n))).toBe(false)
  })

  it('never bets more chips than the player holds', () => {
    let game = rigged({ chips: 60, bet: 10 })
    game = addChips(game, 50)
    expect(game.bet).toBe(60)
    expect(canAddChips(game, 10)).toBe(false)
    expect(addChips(game, 10)).toBe(game)
  })

  it('keeps Deal unavailable until at least 10 chips are bet', () => {
    let game = rigged({ bet: 100 })
    game = clearBet(game)
    expect(game.bet).toBe(0)
    expect(canDeal(game)).toBe(false)
    expect(deal(game, rng)).toBe(game)
    game = addChips(game, 10)
    expect(canDeal(game)).toBe(true)
  })

  it('offers the previous bet again for the next hand', () => {
    const settled = riggedAndSettled({
      bet: 70,
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(settled.chips).toBe(930)
    expect(settled.bet).toBe(70)
    expect(canDeal(settled)).toBe(true)
  })

  it('cuts the repeated bet to what the player can still afford', () => {
    const settled = riggedAndSettled({
      chips: 300,
      bet: 200,
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(settled.chips).toBe(100)
    expect(settled.bet).toBe(100)
  })

  it('offers Leave Table only between hands', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    expect(canLeave(game)).toBe(false)
    expect(leave(game)).toBe(game)
    expect(canLeave(then(game, stand))).toBe(true)
  })

  it('takes no chip changes outside betting', () => {
    const game = rigged({ deal: true, bet: 100, top: ['TS', '9H', '7D', '8C'] })
    expect(addChips(game, 10)).toBe(game)
    expect(clearBet(game)).toBe(game)
  })
})

describe('ending the session', () => {
  it('ends when the chips run out', () => {
    const settled = riggedAndSettled({
      chips: 100,
      bet: 100,
      top: ['TS', '9H', '6D', '8C', 'KC'],
      actions: ['hit'],
    })
    expect(settled.chips).toBe(0)
    expect(settled.phase).toBe('over')
    expect(settled.ending).toBe('broke')
  })

  it('ends when fewer than 10 chips are left', () => {
    const settled = riggedAndSettled({
      chips: 105,
      bet: 100,
      top: ['TS', '9H', '7D', 'TC'],
      actions: ['stand'],
    })
    expect(settled.chips).toBe(5)
    expect(settled.ending).toBe('broke')
  })

  it('ends when the player leaves the table', () => {
    const left = leave(rigged({ chips: 1240, bet: 100 }))
    expect(left.phase).toBe('over')
    expect(left.ending).toBe('left')
    expect(left.chips).toBe(1240)
  })

  it('starts again from 1,000 chips with the same decks and a full shoe', () => {
    const broke = riggedAndSettled({
      decks: 2,
      chips: 100,
      bet: 100,
      top: ['TS', '9H', '6D', '8C', 'KC'],
      actions: ['hit'],
    })
    const fresh = restart(broke, rng)
    expect(fresh.chips).toBe(1000)
    expect(fresh.bet).toBe(10)
    expect(fresh.decks).toBe(2)
    expect(fresh.shoe).toHaveLength(104)
    expect(fresh.phase).toBe('betting')
    expect(fresh.hands).toEqual([])
  })
})

describe('the shoe and shuffling', () => {
  it('reshuffles before a hand once three quarters are used', () => {
    let game = newGame(1, seeded(11))
    const r = seeded(11)
    while (game.shoe.length >= 13) {
      game = { ...game, bet: 10 }
      game = deal(game, r)
      while (game.phase === 'player') game = stand(game, r)
      game = playOutDealer(game, r)
      expect(game.notes).not.toContain('reshuffled')
    }
    game = deal({ ...game, bet: 10 }, r)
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
      bet: 10,
      stack,
      actions: ['hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit'],
    })
    expect(handTotal(game.hands[0].cards).total).toBe(20)
    expect(game.shoe).toHaveLength(1)

    const settled = then(game, stand)
    expect(settled.notes).toContain('shoe-refilled')
    expect(handTotal(settled.dealer).total).toBeGreaterThanOrEqual(17)

    // None of the cards on the table came back round.
    const table = codes([...settled.hands[0].cards, ...settled.dealer])
    expect(new Set(table).size).toBe(table.length)
    expect(cardCount(settled)).toBe(52)
  })

  it('opens a fresh pack if even the discards are empty', () => {
    const game = rigged({ deal: true, bet: 10, top: ['2S', '2H', '2D', '2C'] })
    const next = hit({ ...game, shoe: [], discards: [] }, rng)
    expect(next.notes).toContain('fresh-pack')
    expect(next.hands[0].cards).toHaveLength(3)
    expect(next.shoe).toHaveLength(51)
  })

  it('never loses or duplicates a card over many rounds', () => {
    const r = seeded(5)
    let game = newGame(2, r)
    for (let round = 0; round < 200 && game.phase !== 'over'; round++) {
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
    const r = seeded(seed)
    let game = newGame(decks, r)
    for (let round = 0; round < 300 && game.phase !== 'over'; round++) {
      game = clearBet(game)
      const steps = 1 + Math.floor(r() * 6)
      for (let i = 0; i < steps; i++) game = addChips(game, 10)
      if (!canDeal(game)) game = addChips(game, 10)
      game = deal(game, r)
      for (let moves = 0; game.phase === 'player'; moves++) {
        expect(moves).toBeLessThan(40)
        const legal = legalActions(game)
        const options = (['hit', 'stand', 'double', 'split'] as const).filter(
          (a) => legal[a],
        )
        const choice = options[Math.floor(r() * options.length)]
        const before = game
        game = { hit, stand, double, split }[choice](game, r)
        expect(game).not.toBe(before)
      }
      game = playOutDealer(game, r)
      expect(['betting', 'over']).toContain(game.phase)
      expect(game.hands.every((h) => h.result !== null)).toBe(true)
      expect(game.chips).toBeGreaterThanOrEqual(0)
      expect(game.chips % 5).toBe(0)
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
    const game = rigged({ deal: true, bet: 100, top: ['8S', '9H', '8D', '7C'] })
    const snapshot = JSON.stringify(game)
    split(game, rng)
    hit(game, rng)
    double(game, rng)
    stand(game, rng)
    expect(JSON.stringify(game)).toBe(snapshot)
  })

  it('is reproducible for a given seed', () => {
    const a = deal(newGame(6, seeded(7)), seeded(8))
    const b = deal(newGame(6, seeded(7)), seeded(8))
    expect(a).toEqual(b)
  })
})
