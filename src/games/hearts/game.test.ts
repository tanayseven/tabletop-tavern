import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { bySuit, cards, DECK, type Card } from './cards'
import { BASE_DEAL, LEAD_DEAL, plays, position } from './fixtures'
import {
  collectTrick,
  deal,
  handScores,
  legalCards,
  newGame,
  nextHand,
  passCards,
  passDirection,
  passSource,
  passTarget,
  playCard,
  receivedBy,
  refusal,
  startHand,
  winners,
  winningPlay,
  type Game,
} from './game'

/** A small seeded generator, so shuffles vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Plays `list` in order, collecting each finished trick on the way. */
function playAll(game: Game, list: string): Game {
  let g = game
  for (const card of cards(list)) {
    if (g.phase === 'trick-complete') g = collectTrick(g)
    const next = playCard(g, card)
    expect(next, `${card} should be legal`).not.toBe(g)
    g = next
  }
  return g
}

describe('dealing', () => {
  it('deals 13 cards each, every card once, sorted by suit then rank', () => {
    const hands = deal(seeded(7))
    expect(hands.map((h) => h.length)).toEqual([13, 13, 13, 13])
    expect(new Set(hands.flat()).size).toBe(52)
    expect([...hands.flat()].sort()).toEqual([...DECK].sort())
    for (const hand of hands) expect(hand).toEqual([...hand].sort(bySuit))
  })

  it('sorts clubs, diamonds, spades, hearts', () => {
    const game = startHand({ hands: BASE_DEAL })
    expect(game.hands[0]).toEqual(
      cards('4C 9C AC 3D 8D QD 2S 7S JS 4H 8H JH AH'),
    )
  })

  it('refuses a deal that is not 52 different cards', () => {
    const broken = [BASE_DEAL[0], BASE_DEAL[0], BASE_DEAL[2], BASE_DEAL[3]]
    expect(() => startHand({ hands: broken })).toThrow()
  })

  it('starts a new game with every total at zero, passing left', () => {
    const game = newGame(50, seeded(1))
    expect(game.totals).toEqual([0, 0, 0, 0])
    expect(game.target).toBe(50)
    expect(game.phase).toBe('passing')
  })
})

describe('passing', () => {
  it('cycles left, right, across, none and repeats', () => {
    expect([1, 2, 3, 4, 5, 8].map(passDirection)).toEqual([
      'left',
      'right',
      'across',
      'none',
      'left',
      'none',
    ])
  })

  it('passes left to West, right to East and across to North', () => {
    expect(passTarget(0, 'left')).toBe(1)
    expect(passTarget(0, 'right')).toBe(3)
    expect(passTarget(0, 'across')).toBe(2)
  })

  it('receives from the opposite direction', () => {
    expect(passSource(0, 'left')).toBe(3)
    expect(passSource(0, 'right')).toBe(1)
    expect(passSource(0, 'across')).toBe(2)
  })

  it('has no passing in the fourth hand: the 2♣ is led at once', () => {
    const game = startHand({ hands: BASE_DEAL, handNumber: 4 })
    expect(game.phase).toBe('playing')
    expect(game.turn).toBe(1) // West holds the 2♣
    expect(legalCards(game)).toEqual(['2C'])
  })

  const choices = [
    cards('AC QD AH'),
    cards('KD KS 10H'),
    cards('KC QS QH'),
    cards('AD AS KH'),
  ]

  it('moves every seat’s three cards at once, in the hand’s direction', () => {
    const game = passCards(startHand({ hands: BASE_DEAL }), choices)
    expect(game.phase).toBe('playing')
    // Passing left: you give to West and receive from East.
    expect(game.hands[0]).not.toContain('AH')
    expect(game.hands[1]).toEqual(expect.arrayContaining(cards('AC QD AH')))
    expect(game.hands[0]).toEqual(expect.arrayContaining(cards('AD AS KH')))
    expect(receivedBy(game, 0)).toEqual({ from: 3, cards: cards('AD AS KH') })
    for (const hand of game.hands) {
      expect(hand).toHaveLength(13)
      expect(hand).toEqual([...hand].sort(bySuit))
    }
  })

  it('passes right in the second hand and across in the third', () => {
    const right = passCards(
      startHand({ hands: BASE_DEAL, handNumber: 2 }),
      choices,
    )
    expect(receivedBy(right, 0)?.from).toBe(1)
    expect(right.hands[3]).toEqual(expect.arrayContaining(cards('AC QD AH')))

    const across = passCards(
      startHand({ hands: BASE_DEAL, handNumber: 3 }),
      choices,
    )
    expect(receivedBy(across, 0)?.from).toBe(2)
    expect(across.hands[2]).toEqual(expect.arrayContaining(cards('AC QD AH')))
  })

  it('needs exactly three of the seat’s own cards from everyone', () => {
    const game = startHand({ hands: BASE_DEAL })
    expect(passCards(game, [cards('AC QD'), ...choices.slice(1)])).toBe(game)
    expect(passCards(game, [cards('AC QD AH 4H'), ...choices.slice(1)])).toBe(
      game,
    )
    expect(passCards(game, [cards('AC QD KS'), ...choices.slice(1)])).toBe(game)
  })

  it('may pass the 2♣ and the Queen of Spades; the new holder leads', () => {
    const game = startHand({ hands: BASE_DEAL })
    const passed = passCards(game, [
      cards('AC QD AH'),
      cards('2C KD KS'), // West passes the 2♣ to North
      cards('QS KC QH'),
      cards('AD AS KH'),
    ])
    expect(passed.turn).toBe(2)
    expect(passed.hands[3]).toContain('QS')
  })
})

describe('leading and following', () => {
  it('the holder of the 2♣ must lead it; every other card is refused', () => {
    const game = startHand({ hands: LEAD_DEAL, handNumber: 4 })
    expect(game.turn).toBe(0)
    expect(legalCards(game)).toEqual(['2C'])
    expect(playCard(game, '9C')).toBe(game)
    expect(refusal(game, '9C')).toMatch(/2♣ must lead/)
    expect(refusal(game, '2C')).toBeNull()
  })

  it('must follow suit when it can, and says why', () => {
    const game = position({
      hands: [cards('9C AC 3D 4H'), [], [], []],
      trick: plays('E:5C'),
      turn: 0,
    })
    expect(legalCards(game)).toEqual(cards('9C AC'))
    expect(refusal(game, '3D')).toBe(
      'You must follow clubs while you hold any.',
    )
  })

  it('may play any card with none of the suit led, after the first trick', () => {
    const game = position({
      hands: [cards('3D QS 4H'), [], [], []],
      trick: plays('E:5C'),
      turn: 0,
    })
    expect(legalCards(game)).toEqual(cards('3D QS 4H'))
  })

  it('only the suit led can win a trick', () => {
    expect(winningPlay(plays('Y:5C W:AD N:2C E:KH')).seat).toBe(0)
    expect(winningPlay(plays('Y:5C W:AD N:JC E:AS')).seat).toBe(2)
  })

  it('the winner takes the cards and leads the next trick', () => {
    let game = startHand({ hands: BASE_DEAL, handNumber: 4 })
    game = playAll(game, '2C 3C 7C 4C') // West, North, East, You
    expect(game.phase).toBe('trick-complete')
    expect(game.trick).toHaveLength(4)
    expect(game.turn).toBe(3) // East's 7♣
    expect(game.taken[3]).toHaveLength(4)
    expect(legalCards(game)).toEqual([])

    game = collectTrick(game)
    expect(game.phase).toBe('playing')
    expect(game.trick).toEqual([])
    expect(game.trickNumber).toBe(1)
    expect(game.turn).toBe(3)
  })
})

describe('hearts and the Queen of Spades', () => {
  it('no hearts or Queen on the first trick while holding anything else', () => {
    const game = position({
      hands: [cards('3D QS 4H AH'), [], [], []],
      trick: plays('W:2C'),
      trickNumber: 0,
      turn: 0,
    })
    expect(legalCards(game)).toEqual(['3D'])
    expect(refusal(game, 'QS')).toMatch(/first trick/)
  })

  it('a hand of nothing but point cards may play one on the first trick', () => {
    const game = position({
      hands: [cards('QS 4H AH'), [], [], []],
      trick: plays('W:2C'),
      trickNumber: 0,
      turn: 0,
    })
    expect(legalCards(game)).toEqual(cards('QS 4H AH'))
  })

  it('hearts cannot be led before they are broken', () => {
    const game = position({
      hands: [cards('3D 4H AH'), [], [], []],
      turn: 0,
    })
    expect(legalCards(game)).toEqual(['3D'])
    expect(refusal(game, '4H')).toMatch(/not broken/)
  })

  it('once a heart has been played, hearts may be led', () => {
    let game = position({
      hands: [
        cards('3D 9C 4H'),
        cards('5D 6D'),
        cards('2H 9S'),
        cards('7D 8D'),
      ],
      turn: 0,
    })
    game = playAll(game, '3D 5D 2H 7D')
    expect(game.heartsBroken).toBe(true)
    game = collectTrick(game)
    expect(game.turn).toBe(3)

    const yours = { ...game, turn: 0 as const }
    expect(legalCards(yours)).toEqual(cards('9C 4H'))
  })

  it('a leader holding only hearts may lead one before they are broken', () => {
    const game = position({ hands: [cards('4H AH'), [], [], []], turn: 0 })
    expect(legalCards(game)).toEqual(cards('4H AH'))
    const next = playCard(game, '4H')
    expect(next.heartsBroken).toBe(true)
  })

  it('the Queen of Spades may be led any time and does not break hearts', () => {
    const game = position({ hands: [cards('QS 4H'), [], [], []], turn: 0 })
    expect(legalCards(game)).toEqual(['QS'])
    expect(playCard(game, 'QS').heartsBroken).toBe(false)
  })
})

describe('scoring', () => {
  const others = (exclude: readonly Card[]) =>
    DECK.filter((card) => !exclude.includes(card))
  const hearts = DECK.filter((card) => card.endsWith('H'))

  it('scores 1 a heart and 13 for the Queen: 26 every hand', () => {
    const taken = [
      cards('2H 3H 4H 5C'),
      cards('QS 6D'),
      cards('5H 6H 7H 8H 9H 10H JH QH KH AH'),
      [],
    ]
    const { scores, moon } = handScores(taken)
    expect(scores).toEqual([3, 13, 10, 0])
    expect(scores.reduce((a, b) => a + b)).toBe(26)
    expect(moon).toBeNull()
  })

  it('every heart and the Queen shoots the moon: 0 and 26 for the others', () => {
    const shooter = [...hearts, 'QS' as Card]
    const rest = others(shooter)
    const { scores, moon } = handScores([
      rest.slice(0, 13),
      shooter,
      rest.slice(13, 26),
      rest.slice(26),
    ])
    expect(moon).toBe(1)
    expect(scores).toEqual([26, 0, 26, 26])
  })

  it('every heart without the Queen is not a moon: it scores 13', () => {
    const { scores, moon } = handScores([hearts, ['QS'], [], []])
    expect(moon).toBeNull()
    expect(scores).toEqual([13, 13, 0, 0])
  })

  /** Plays the last trick of a hand: everything else already taken. */
  function lastTrick(totals: number[], target: 100 | 50 = 100): Game {
    const final = cards('2D 3D 4D 5D')
    const rest = others(final)
    // You took every heart, West the Queen, nobody else a point.
    const yours = rest.filter((c) => c.endsWith('H'))
    const wests = ['QS' as Card]
    const others3 = rest.filter((c) => !c.endsWith('H') && c !== 'QS')
    let game = position({
      hands: [[final[0]], [final[1]], [final[2]], [final[3]]],
      taken: [yours, wests, others3, []],
      trickNumber: 12,
      heartsBroken: true,
      totals,
      target,
      turn: 0,
    })
    game = playAll(game, '2D 3D 4D 5D')
    return collectTrick(game)
  }

  it('adds the hand to the running totals and deals on with the cycle', () => {
    const game = lastTrick([10, 20, 30, 40])
    expect(game.phase).toBe('hand-over')
    expect(game.handScores).toEqual([13, 13, 0, 0])
    expect(game.totals).toEqual([23, 33, 30, 40])

    const next = nextHand({ ...game, handNumber: 1 }, seeded(3))
    expect(next.handNumber).toBe(2)
    expect(next.totals).toEqual([23, 33, 30, 40])
    expect(passDirection(next.handNumber)).toBe('right')
    expect(next.phase).toBe('passing')
  })

  describe('the end of the game', () => {
    it('ends after the hand in which someone reaches 100; lowest wins', () => {
      const game = lastTrick([90, 50, 60, 70])
      expect(game.totals).toEqual([103, 63, 60, 70])
      expect(game.phase).toBe('game-over')
      expect(winners(game)).toEqual([2])
    })

    it('shares the win between players tied on the lowest total', () => {
      const game = lastTrick([90, 50, 63, 70])
      expect(winners(game)).toEqual([1, 2])
    })

    it('does not end a hand early when points pass 100 part-way', () => {
      let game = position({
        hands: [cards('2D 4H'), cards('3D 5H'), cards('4D 6H'), cards('5D 7H')],
        taken: [cards('QS 8H'), [], [], []],
        heartsBroken: true,
        totals: [95, 0, 0, 0],
        turn: 0,
      })
      game = collectTrick(playAll(game, '2D 3D 4D 5D'))
      expect(game.phase).toBe('playing')
      expect(game.totals).toEqual([95, 0, 0, 0])
      expect(winners(game)).toEqual([])
    })

    it('a short game ends at 50', () => {
      expect(lastTrick([40, 0, 0, 0], 50).phase).toBe('game-over')
      expect(lastTrick([40, 0, 0, 0], 100).phase).toBe('hand-over')
    })

    it('does nothing once the game is over', () => {
      const game = lastTrick([90, 50, 60, 70])
      expect(nextHand(game, seeded(1))).toBe(game)
      expect(playCard(game, '2C')).toBe(game)
    })
  })
})
