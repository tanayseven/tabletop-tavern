import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { cardFromCode, cardId, KING, type Card } from './cards'
import {
  availableRefs,
  canRemove,
  cardAt,
  columnOf,
  coverers,
  deal,
  dealFrom,
  isAvailable,
  isStuck,
  isWon,
  MAX_DEAL_NUMBER,
  outcome,
  packFor,
  PASS_OPTIONS,
  positionAt,
  pyramidLeft,
  randomDealNumber,
  remove,
  rowOf,
  stockTurn,
  TARGET,
  turnStock,
  type Game,
  type Passes,
  type Ref,
} from './game'
import {
  clean,
  CLEAR_ALL_BUT_TOP,
  covering,
  hopeless,
  oneHope,
  wasteKing,
} from './fixtures'

const code = (card: Card | null) => (card ? cardId(card) : null)

/** Turns the stock `n` times. */
function turns(game: Game, n: number): Game {
  for (let i = 0; i < n; i++) game = turnStock(game)
  return game
}

/** Replays clicks the way the doc's test cases list them, pairs in order. */
function clearAllButTop(game: Game): Game {
  const clicks = [...CLEAR_ALL_BUT_TOP]
  while (clicks.length > 0) {
    const first = clicks.shift()!
    if (cardAt(game, first)!.rank === KING) {
      game = remove(game, [first])
    } else {
      game = remove(game, [first, clicks.shift()!])
    }
  }
  return game
}

describe('pyramid geometry', () => {
  it('numbers seven rows of 1 to 7 positions', () => {
    expect(rowOf(0)).toBe(0)
    expect(rowOf(1)).toBe(1)
    expect(rowOf(2)).toBe(1)
    expect(rowOf(20)).toBe(5)
    expect(rowOf(21)).toBe(6)
    expect(rowOf(27)).toBe(6)
    expect(columnOf(27)).toBe(6)
    expect(positionAt(6, 0)).toBe(21)
  })

  it('covers each card with the two below it, and the bottom row with none', () => {
    expect(coverers(0)).toEqual([1, 2])
    expect(coverers(15)).toEqual([21, 22])
    expect(coverers(20)).toEqual([26, 27])
    expect(coverers(21)).toEqual([])
  })
})

describe('dealing', () => {
  it('lays out 28 cards in the pyramid and 24 in the stock, waste empty', () => {
    const game = deal(42, 'standard')
    expect(game.pyramid).toHaveLength(28)
    expect(game.pyramid.every((card) => card !== null)).toBe(true)
    expect(game.stock).toHaveLength(24)
    expect(game.waste).toEqual([])
    expect(game.pass).toBe(1)
    expect(game.dealNumber).toBe(42)
  })

  it('deals each of the 52 cards exactly once', () => {
    const game = deal(7, 'standard')
    const all = [...game.pyramid, ...game.stock].map(code)
    expect(new Set(all).size).toBe(52)
  })

  it('makes only the seven bottom-row cards available at the start', () => {
    const game = deal(3, 'standard')
    expect(availableRefs(game)).toEqual([21, 22, 23, 24, 25, 26, 27])
  })

  it('always deals the same cards for the same number, on every level', () => {
    const a = deal(7, 'strict')
    const b = deal(7, 'relaxed')
    expect(a.pyramid.map(code)).toEqual(b.pyramid.map(code))
    expect(a.stock.map(code)).toEqual(b.stock.map(code))
    expect(packFor(7).map(cardId)).not.toEqual(packFor(8).map(cardId))
  })

  it('picks deal numbers from 1 to the maximum', () => {
    expect(randomDealNumber(() => 0)).toBe(1)
    expect(randomDealNumber(() => 0.999999999)).toBe(MAX_DEAL_NUMBER)
  })

  it('refuses a pack that is not exactly the 52 cards', () => {
    const pack = clean()
    expect(() => dealFrom(pack.slice(1), 'standard')).toThrow()
    expect(() => dealFrom([pack[1], ...pack.slice(1)], 'standard')).toThrow()
  })

  it('lists three pass levels, Standard allowing three passes', () => {
    expect(PASS_OPTIONS.map((o) => [o.id, o.limit])).toEqual([
      ['relaxed', null],
      ['standard', 3],
      ['strict', 1],
    ])
  })
})

describe('pairing and removing', () => {
  const game = dealFrom(clean(), 'standard')

  it('removes two available cards that total 13', () => {
    // A♠ and Q♠ in the bottom row.
    const next = remove(game, [21, 22])
    expect(next.pyramid[21]).toBeNull()
    expect(next.pyramid[22]).toBeNull()
    expect(pyramidLeft(next)).toBe(26)
  })

  it('removes a King on its own', () => {
    const next = remove(game, [27])
    expect(next.pyramid[27]).toBeNull()
    expect(pyramidLeft(next)).toBe(27)
  })

  it('leaves two cards that do not total 13', () => {
    // A♠ and 2♠.
    expect(canRemove(game, [21, 23])).toBe(false)
    expect(remove(game, [21, 23])).toBe(game)
  })

  it('does not remove a lone card that is not a King, or a card with itself', () => {
    expect(canRemove(game, [21])).toBe(false)
    expect(canRemove(game, [27, 27])).toBe(false)
  })

  it('refuses a covered card', () => {
    // The 4♥ at 15 is covered by the A♠ and Q♠.
    expect(isAvailable(game, 15)).toBe(false)
    // 4♥ + 9♥ total 13, but both are covered.
    expect(canRemove(game, [15, 16])).toBe(false)
  })

  it('makes a card available once both cards covering it are gone', () => {
    expect(isAvailable(remove(game, [21, 22]), 15)).toBe(true)
  })

  it('leaves a card covered while one of its two covers remains', () => {
    // A♠ and Q♠ gone: the 9♥ at 16 is still under the 2♠ at 23.
    const next = remove(game, [21, 22])
    expect(isAvailable(next, 16)).toBe(false)
  })

  it('never pairs a card with the card still covering it', () => {
    // The K♣ is gone, so only the 4♠ covers the 9♥ above it.
    const next = remove(dealFrom(covering(), 'standard'), [22])
    expect(code(next.pyramid[15])).toBe('9H')
    expect(code(next.pyramid[21])).toBe('4S')
    expect(canRemove(next, [21, 15])).toBe(false)
    expect(remove(next, [21, 15])).toBe(next)
  })

  it('pairs every value with its partner to 13', () => {
    for (let rank = 1; rank < KING; rank++) {
      expect(rank + (TARGET - rank)).toBe(13)
    }
  })
})

describe('stock and waste', () => {
  const game = dealFrom(clean(), 'standard')

  it('turns one card from the stock onto the waste', () => {
    const next = turnStock(game)
    expect(next.stock).toHaveLength(23)
    expect(next.waste.map(code)).toEqual(['10D'])
  })

  it('pairs the top waste card with an available pyramid card', () => {
    // 10♦ on the waste, 3♥ at 25.
    const next = remove(turnStock(game), ['waste', 25])
    expect(next.waste).toEqual([])
    expect(pyramidLeft(next)).toBe(27)
  })

  it('makes only the top waste card available', () => {
    // J♦ lies on the 10♦: the 10♦ cannot pair with the 3♥ yet.
    let next = turns(game, 2)
    expect(code(cardAt(next, 'waste'))).toBe('JD')
    next = remove(next, ['waste', 23]) // J♦ with 2♠
    expect(code(cardAt(next, 'waste'))).toBe('10D')
    next = remove(next, ['waste', 25]) // 10♦ with 3♥
    expect(next.waste).toEqual([])
  })

  it('removes a King on the waste on its own', () => {
    const next = remove(turnStock(dealFrom(wasteKing(), 'standard')), ['waste'])
    expect(next.waste).toEqual([])
  })

  it('turns the waste back over in the same order while passes are left', () => {
    let next = turns(game, 24)
    expect(next.stock).toEqual([])
    expect(stockTurn(next)).toBe('recycled')
    next = turnStock(next)
    expect(next.pass).toBe(2)
    expect(next.stock.map(code)).toEqual(game.stock.map(code))
    expect(code(cardAt(turnStock(next), 'waste'))).toBe('10D')
  })

  it('does nothing with an empty stock and no passes left', () => {
    const strict = turns(dealFrom(clean(), 'strict'), 24)
    expect(stockTurn(strict)).toBe('no-passes')
    expect(turnStock(strict)).toBe(strict)
    expect(outcome(strict)).toBe('playing') // pyramid pairs remain
  })

  it('allows three passes on Standard', () => {
    let next = game
    for (let pass = 0; pass < 2; pass++) next = turnStock(turns(next, 24))
    expect(next.pass).toBe(3)
    expect(stockTurn(turns(next, 24))).toBe('no-passes')
  })

  it('allows any number of passes on Relaxed', () => {
    let next = dealFrom(clean(), 'relaxed')
    for (let pass = 0; pass < 10; pass++) next = turnStock(turns(next, 24))
    expect(next.pass).toBe(11)
    expect(next.stock).toHaveLength(24)
  })

  it('does nothing when both stock and waste are empty', () => {
    let next = turns(dealFrom(clean(), 'relaxed'), 24)
    next = { ...next, waste: [] }
    expect(stockTurn(next)).toBe('empty')
    expect(turnStock(next)).toBe(next)
  })
})

describe('winning and losing', () => {
  it('wins on clearing the pyramid, even with cards left in the stock', () => {
    let game = clearAllButTop(dealFrom(clean(), 'standard'))
    expect(pyramidLeft(game)).toBe(1)
    expect(outcome(game)).toBe('playing')
    game = remove(game, [0])
    expect(outcome(game)).toBe('won')
    expect(game.stock).toHaveLength(24)
  })

  it('loses a deal with no possible removal straight away', () => {
    expect(outcome(dealFrom(hopeless(), 'strict'))).toBe('lost')
  })

  it('loses a hopeless deal even with passes to spare on Relaxed', () => {
    expect(outcome(dealFrom(hopeless(), 'relaxed'))).toBe('lost')
  })

  it('is not lost while a card to come could help, and is once none can', () => {
    let game = dealFrom(oneHope(), 'strict')
    expect(outcome(game)).toBe('playing')
    game = turnStock(game)
    expect(code(cardAt(game, 'waste'))).toBe('JC')
    game = remove(game, ['waste', 25])
    expect(outcome(game)).toBe('lost')
    expect(pyramidLeft(game)).toBe(27)
  })

  it('counts the waste as still to come only while a pass remains', () => {
    // Turn the J♣ and bury it under the next card: on Strict it can never
    // come back, on Standard the next pass brings it round again.
    const buried = (passes: Passes) =>
      turns(turnStock(dealFrom(oneHope(), passes)), 23)
    expect(isStuck(buried('strict'))).toBe(true)
    expect(isStuck(buried('standard'))).toBe(false)
  })

  it('is not stuck while an available pair exists', () => {
    expect(isStuck(dealFrom(clean(), 'strict'))).toBe(false)
  })
})

/** A small seeded generator, so the random games are reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/**
 * Plays a whole deal: removes a random legal King or pair when there is one,
 * otherwise turns the stock. Returns the end and the number of actions.
 */
function playOut(game: Game, rng: Rng): { game: Game; actions: number } {
  let actions = 0
  while (outcome(game) === 'playing') {
    const refs = availableRefs(game)
    const options: Ref[][] = []
    refs.forEach((a, i) => {
      if (canRemove(game, [a])) options.push([a])
      for (const b of refs.slice(i + 1)) {
        if (canRemove(game, [a, b])) options.push([a, b])
      }
    })
    const next =
      options.length > 0
        ? remove(game, options[Math.floor(rng() * options.length)])
        : turnStock(game)
    // Playing never stalls: while the game is on, something always happens.
    expect(next).not.toBe(game)
    game = next
    actions++
    if (actions > 10_000) throw new Error('game did not end')
  }
  return { game, actions }
}

describe('whole games', () => {
  it('always ends in a win or a loss, on every level', () => {
    for (const passes of ['relaxed', 'standard', 'strict'] as const) {
      for (let n = 1; n <= 40; n++) {
        const { game } = playOut(deal(n, passes), seeded(n))
        expect(['won', 'lost']).toContain(outcome(game))
        // Removed cards leave for good; nothing is ever duplicated.
        const left = [
          ...game.pyramid.filter((c): c is Card => c !== null),
          ...game.stock,
          ...game.waste,
        ].map(cardId)
        expect(new Set(left).size).toBe(left.length)
      }
    }
  })

  it('calls a game stuck exactly when no turn of the stock can lead to a removal', () => {
    // Brute force: turn the stock over and over (a full cycle and a bit more,
    // which is all Relaxed can ever show) and see whether a removal turns up.
    const removable = (g: Game) => {
      const refs = availableRefs(g)
      return refs.some(
        (a, i) =>
          canRemove(g, [a]) ||
          refs.slice(i + 1).some((b) => canRemove(g, [a, b])),
      )
    }
    const reachable = (g: Game) => {
      const turns = 2 * (g.stock.length + g.waste.length) + 2
      for (let i = 0; i <= turns; i++) {
        if (removable(g)) return true
        const next = turnStock(g)
        if (next === g) return false
        g = next
      }
      return false
    }
    let checked = 0
    for (const passes of ['relaxed', 'standard', 'strict'] as const) {
      for (let n = 1; n <= 30; n++) {
        const rng = seeded(n * 31 + 7)
        let game = deal(n, passes)
        for (let step = 0; step < 400 && !isWon(game); step++) {
          expect(isStuck(game)).toBe(!reachable(game))
          checked++
          const refs = availableRefs(game)
          const options: Ref[][] = []
          refs.forEach((a, i) => {
            if (canRemove(game, [a])) options.push([a])
            for (const b of refs.slice(i + 1)) {
              if (canRemove(game, [a, b])) options.push([a, b])
            }
          })
          // Sometimes turn the stock even when a removal is there, so the
          // positions checked include mid-pass wastes on every level.
          const next =
            options.length > 0 && rng() < 0.6
              ? remove(game, options[Math.floor(rng() * options.length)])
              : turnStock(game)
          if (next === game) break
          game = next
        }
      }
    }
    expect(checked).toBeGreaterThan(1000)
  })

  it('clears the fixed layout card by card', () => {
    const game = remove(clearAllButTop(dealFrom(clean(), 'strict')), [0])
    expect(outcome(game)).toBe('won')
    expect(cardFromCode('KS')).toEqual({ rank: 13, suit: 0 })
  })
})
