import { describe, expect, it } from 'vitest'
import type { Rng } from '../shared/difficulty'
import { cardFromCode, cardId, shortName, type Card, type Suit } from './cards'
import {
  allCards,
  buildProblem,
  COLUMN_COUNT,
  deal,
  finishStep,
  foundationTarget,
  gameOf,
  isWon,
  move,
  picked,
  readyToFinish,
  turnStock,
  type Draw,
  type Game,
  type Outcome,
  type Source,
  type Target,
} from './game'

/** A small seeded generator, so play-outs vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

const cards = (codes: readonly string[]): Card[] => codes.map(cardFromCode)

/**
 * A prepared table, written the way the design doc's test cases are: card
 * codes, with stock and waste listed bottom first so the last is the top.
 */
function layout(spec: {
  stock?: string[]
  waste?: string[]
  found?: Partial<Record<'S' | 'H' | 'D' | 'C', number>>
  cols?: string[][]
  draw?: Draw
}): Game {
  const found = spec.found ?? {}
  return gameOf({
    stock: cards(spec.stock ?? []),
    waste: cards(spec.waste ?? []),
    foundations: { 0: found.S, 1: found.H, 2: found.D, 3: found.C },
    tableau: (spec.cols ?? []).map(cards),
    draw: spec.draw,
  })
}

/** The codes of a pile, face-down cards prefixed with `-`. */
function codes(pile: readonly Card[]): string[] {
  return pile.map((card) => (card.faceUp ? '' : '-') + cardId(card))
}

function moved(outcome: Outcome): Game {
  if (!outcome.ok) throw new Error(`Refused: ${outcome.reason}`)
  return outcome.game
}

function refusal(outcome: Outcome): string {
  if (outcome.ok) throw new Error('Expected the move to be refused')
  return outcome.reason
}

const col = (column: number, index: number): Source => ({
  kind: 'tableau',
  column,
  index,
})
const toCol = (column: number): Target => ({ kind: 'tableau', column })
const toFound = (suit: Suit): Target => ({ kind: 'foundation', suit })
const HEARTS: Suit = 1
const SPADES: Suit = 0

describe('deal', () => {
  it('puts 1 to 7 cards in the columns, only the last face up, and 24 in the stock', () => {
    const game = deal(1, seeded(1))
    expect(game.tableau.map((column) => column.length)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ])
    for (const column of game.tableau) {
      expect(column.slice(0, -1).every((card) => !card.faceUp)).toBe(true)
      expect(column[column.length - 1].faceUp).toBe(true)
    }
    expect(game.stock).toHaveLength(24)
    expect(game.stock.every((card) => !card.faceUp)).toBe(true)
    expect(game.waste).toEqual([])
    expect(game.foundations).toEqual([[], [], [], []])
    expect(game.moves).toBe(0)
  })

  it('uses each of the 52 cards exactly once, in every deal', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const ids = allCards(deal(3, seeded(seed))).map(cardId)
      expect(ids).toHaveLength(52)
      expect(new Set(ids).size).toBe(52)
    }
  })

  it('is deterministic for the same rng, and varies between seeds', () => {
    const a = deal(1, seeded(4))
    expect(deal(1, seeded(4))).toEqual(a)
    expect(deal(1, seeded(5))).not.toEqual(a)
  })

  it('remembers the draw', () => {
    expect(deal(3, seeded(1)).draw).toBe(3)
  })
})

describe('the stock and waste', () => {
  it('Draw One turns one card at a time onto the waste', () => {
    const game = layout({ stock: ['KD', '3C', '9S'], cols: [['10H'], ['4S']] })

    const once = turnStock(game)
    expect(codes(once.waste)).toEqual(['9S'])
    expect(codes(once.stock)).toEqual(['-KD', '-3C'])

    const twice = turnStock(once)
    expect(codes(twice.waste)).toEqual(['9S', '3C'])
    expect(twice.moves).toBe(2)
  })

  it('Draw Three turns three in order, the last on top and the only one playable', () => {
    const game = layout({
      draw: 3,
      stock: ['QS', '5H', 'QD', '7C', '4H'],
      cols: [['5S'], ['KC'], ['8D']],
    })
    const turned = turnStock(game)
    expect(codes(turned.waste)).toEqual(['4H', '7C', 'QD'])
    expect(picked(turned, { kind: 'waste' })).toEqual([cardFromCode('QD')])

    // 4♥ would fit on 5♠, but it is buried: only Q♦ comes off the waste.
    expect(refusal(move(turned, { kind: 'waste' }, toCol(0)))).toMatch(
      /Q♦ can't go on 5♠/,
    )
    expect(moved(move(turned, { kind: 'waste' }, toCol(1))).tableau[1]).toEqual(
      cards(['KC', 'QD']),
    )
  })

  it('Draw Three turns what remains when fewer than three are left', () => {
    const game = layout({ draw: 3, stock: ['QS', '5H'] })
    const turned = turnStock(game)
    expect(codes(turned.waste)).toEqual(['5H', 'QS'])
    expect(turned.stock).toEqual([])
  })

  it('takes the waste back in its original order when the stock is empty', () => {
    const game = layout({ waste: ['2C', '9D', 'JS'], cols: [['6H'], ['10S']] })
    const turned = turnStock(game)
    expect(turned.waste).toEqual([])
    expect(turned.stock).toHaveLength(3)
    expect(turned.stock.every((card) => !card.faceUp)).toBe(true)
    expect(turned.moves).toBe(1)

    // The first card of the old waste comes round first.
    expect(codes(turnStock(turned).waste)).toEqual(['2C'])
  })

  it('does nothing when both the stock and waste are empty', () => {
    const game = layout({ cols: [['6H']] })
    expect(turnStock(game)).toBe(game)
  })
})

describe('building on the tableau', () => {
  const build = layout({
    cols: [
      ['-4D', '8C'],
      ['-9S', '7H'],
      ['-JD', '7S'],
      ['-3C', 'JS'],
    ],
  })

  it('takes a card one rank lower of the opposite colour', () => {
    const next = moved(move(build, col(1, 1), toCol(0)))
    expect(codes(next.tableau[0])).toEqual(['-4D', '8C', '7H'])
    // ...and the 9♠ it uncovered turns face up.
    expect(codes(next.tableau[1])).toEqual(['9S'])
    expect(next.moves).toBe(1)
  })

  it('refuses a card of the same colour, with a reason', () => {
    expect(refusal(move(build, col(2, 1), toCol(0)))).toBe(
      "7♠ can't go on 8♣: it needs the opposite colour.",
    )
  })

  it('refuses a card of the wrong rank, with a reason', () => {
    expect(refusal(move(build, col(1, 1), toCol(3)))).toBe(
      "7♥ can't go on J♠: it needs a card one rank higher.",
    )
  })

  it('refuses a move back into the same column', () => {
    expect(refusal(move(build, col(1, 1), toCol(1)))).toMatch(/already/)
  })

  const emptyColumn = layout({
    cols: [[], ['-3D', '-6C', 'KD'], ['QC'], ['5H']],
  })

  it('lets a King into an empty column', () => {
    const next = moved(move(emptyColumn, col(1, 2), toCol(0)))
    expect(codes(next.tableau[0])).toEqual(['KD'])
    expect(codes(next.tableau[1])).toEqual(['-3D', '6C'])
  })

  it('refuses any other card from an empty column', () => {
    expect(refusal(move(emptyColumn, col(2, 0), toCol(0)))).toBe(
      'Only a King can go into an empty column.',
    )
  })

  it('moves a run of face-up cards together', () => {
    const game = layout({
      cols: [['9S'], ['-5C', '8H', '7C', '6D'], ['JH']],
    })
    const next = moved(move(game, col(1, 1), toCol(0)))
    expect(codes(next.tableau[0])).toEqual(['9S', '8H', '7C', '6D'])
    expect(codes(next.tableau[1])).toEqual(['5C'])
    expect(next.moves).toBe(1)
  })

  it('never moves a face-down card', () => {
    const game = layout({ cols: [['-KS', 'QH'], []] })
    expect(picked(game, col(0, 0))).toEqual([])
    expect(refusal(move(game, col(0, 0), toCol(1)))).toMatch(/Nothing/)
  })

  it('refuses to build on a face-down card', () => {
    expect(buildProblem(cardFromCode('7H'), cards(['-8C']))).toMatch(/face-up/)
  })
})

describe('the foundations', () => {
  it('takes an Ace onto its empty foundation', () => {
    const game = layout({
      stock: ['5C', '9D'],
      waste: ['AH'],
      cols: [['-7S', 'QC'], ['4D'], ['-2C', '-8H', 'JS']],
    })
    const next = moved(move(game, { kind: 'waste' }, toFound(HEARTS)))
    expect(codes(next.foundations[HEARTS])).toEqual(['AH'])
    expect(next.waste).toEqual([])
  })

  it('accepts only the next card of the same suit', () => {
    const game = layout({
      found: { S: 1 },
      cols: [['-6D', '3S'], ['-KC', '2S'], ['9H']],
    })
    expect(refusal(move(game, col(0, 1), toFound(SPADES)))).toBe(
      'The ♠ foundation needs the 2♠ next.',
    )
    expect(refusal(move(game, col(2, 0), toFound(SPADES)))).toBe(
      'Only spades go on the ♠ foundation.',
    )

    const two = moved(move(game, col(1, 1), toFound(SPADES)))
    const three = moved(move(two, col(0, 1), toFound(SPADES)))
    expect(codes(three.foundations[SPADES])).toEqual(['AS', '2S', '3S'])
    // Both columns uncovered a card, and both turned face up.
    expect(codes(three.tableau[0])).toEqual(['6D'])
    expect(codes(three.tableau[1])).toEqual(['KC'])
  })

  it("brings a foundation's top card back down to the tableau", () => {
    const game = layout({ found: { H: 7 }, cols: [['-2D', '8C'], ['QS']] })
    const next = moved(
      move(game, { kind: 'foundation', suit: HEARTS }, toCol(0)),
    )
    expect(codes(next.tableau[0])).toEqual(['-2D', '8C', '7H'])
    expect(next.foundations[HEARTS]).toHaveLength(6)
  })

  it('refuses a run of more than one card', () => {
    const game = layout({
      found: { H: 7 },
      cols: [['9S'], ['-5C', '8H', '7C', '6D']],
    })
    expect(refusal(move(game, col(1, 1), toFound(HEARTS)))).toBe(
      'Only one card at a time can go to a foundation.',
    )
  })

  it('refuses a move from one foundation to another', () => {
    const game = layout({ found: { H: 1 } })
    expect(
      refusal(
        move(game, { kind: 'foundation', suit: HEARTS }, toFound(HEARTS)),
      ),
    ).toMatch(/already on a foundation/)
  })

  it('names the one foundation a single card can go up to', () => {
    const game = layout({ waste: ['AH'], cols: [['9S'], ['-5C', '8H', '7C']] })
    expect(foundationTarget(game, { kind: 'waste' })).toEqual(toFound(HEARTS))
    expect(foundationTarget(game, col(0, 0))).toBeNull()
    expect(foundationTarget(game, col(1, 1))).toBeNull()
  })
})

describe('flipping', () => {
  it('turns up only the top face-down card a move uncovers', () => {
    const game = layout({ cols: [['-JH', '-2S', '4C'], ['5D'], ['-8C', 'KS']] })
    const next = moved(move(game, col(0, 2), toCol(1)))
    expect(codes(next.tableau[0])).toEqual(['-JH', '2S'])
  })

  it('leaves the original game untouched', () => {
    const game = layout({ cols: [['-JH', '-2S', '4C'], ['5D']] })
    const before = structuredClone(game)
    moved(move(game, col(0, 2), toCol(1)))
    expect(game).toEqual(before)
  })
})

describe('winning and auto-complete', () => {
  it('wins when the 52nd card goes up', () => {
    const game = layout({
      stock: ['KC'],
      found: { S: 13, H: 13, D: 13, C: 12 },
    })
    expect(isWon(game)).toBe(false)
    const drawn = turnStock(game)
    const won = moved(move(drawn, { kind: 'waste' }, toFound(3)))
    expect(isWon(won)).toBe(true)
    expect(won.moves).toBe(2)
  })

  const nearlyDone = layout({
    found: { S: 10, H: 10, D: 9, C: 11 },
    cols: [
      ['KH', 'QS', 'JD'],
      ['KS', 'QD'],
      ['KD', 'QC', 'JH'],
      ['KC', 'QH'],
      ['-JS', '10D'],
    ],
  })

  it('does not finish itself while a card is face down', () => {
    expect(readyToFinish(nearlyDone)).toBe(false)
  })

  it('finishes itself once everything is face up, lowest card first', () => {
    const next = moved(move(nearlyDone, col(4, 1), toFound(2)))
    expect(codes(next.tableau[4])).toEqual(['JS'])
    expect(readyToFinish(next)).toBe(true)

    // The lowest card that can go up is J♦ (the J♥ and J♠ tie it on rank, and
    // the earlier column wins).
    const first = finishStep(next)
    expect(codes(first.foundations[2]).at(-1)).toBe('JD')

    let game = next
    let steps = 0
    while (readyToFinish(game)) {
      const after = finishStep(game)
      expect(after).not.toBe(game)
      game = after
      steps++
    }
    expect(isWon(game)).toBe(true)
    expect(steps).toBe(11)
  })

  it('is not ready to finish while the stock or waste holds a card', () => {
    expect(readyToFinish(layout({ stock: ['KC'] }))).toBe(false)
    expect(readyToFinish(layout({ waste: ['KC'] }))).toBe(false)
  })

  it('returns the same game when no card can go up', () => {
    const stuck = layout({ cols: [['KS']] })
    expect(finishStep(stuck)).toBe(stuck)
  })
})

/** Every legal move from here, plus turning the stock if it does anything. */
function legalActions(game: Game): Game[] {
  const sources: Source[] = [{ kind: 'waste' }]
  for (const suit of [0, 1, 2, 3] as Suit[]) {
    sources.push({ kind: 'foundation', suit })
  }
  game.tableau.forEach((column, c) =>
    column.forEach((card, index) => {
      if (card.faceUp) sources.push(col(c, index))
    }),
  )
  const targets: Target[] = [
    ...([0, 1, 2, 3] as Suit[]).map(toFound),
    ...Array.from({ length: COLUMN_COUNT }, (_, c) => toCol(c)),
  ]

  const next: Game[] = []
  for (const source of sources) {
    for (const target of targets) {
      const outcome = move(game, source, target)
      if (outcome.ok) next.push(outcome.game)
    }
  }
  const turned = turnStock(game)
  if (turned !== game) next.push(turned)
  return next
}

/** The invariants every reachable game must keep. */
function expectConsistent(game: Game) {
  const ids = allCards(game).map(cardId)
  expect(ids).toHaveLength(52)
  expect(new Set(ids).size).toBe(52)

  expect(game.stock.every((card) => !card.faceUp)).toBe(true)
  expect(game.waste.every((card) => card.faceUp)).toBe(true)

  game.foundations.forEach((pile, suit) =>
    pile.forEach((card, i) => {
      expect(card.suit).toBe(suit)
      expect(card.rank).toBe(i + 1)
    }),
  )

  for (const column of game.tableau) {
    if (column.length === 0) continue
    // Face-down cards only ever sit under face-up ones, and the top is up.
    const firstUp = column.findIndex((card) => card.faceUp)
    expect(firstUp).toBeGreaterThanOrEqual(0)
    expect(column.slice(firstUp).every((card) => card.faceUp)).toBe(true)
    // The face-up part is always a legal run: one lower, opposite colour.
    for (let i = firstUp + 1; i < column.length; i++) {
      expect(
        buildProblem(column[i], column.slice(0, i)),
        `${shortName(column[i])} on ${shortName(column[i - 1])}`,
      ).toBeNull()
    }
  }
}

describe('play-outs', () => {
  /**
   * Plays random legal actions, preferring foundations so some games get far.
   * Bounded: Klondike can cycle the stock forever, so a play-out stops after a
   * fixed number of actions whether or not it is won.
   */
  function playOut(draw: Draw, seed: number) {
    const rng = seeded(seed)
    let game = deal(draw, rng)
    for (let step = 0; step < 400 && !isWon(game); step++) {
      expectConsistent(game)
      if (readyToFinish(game)) {
        game = finishStep(game)
        continue
      }
      const options = legalActions(game)
      expect(options.length).toBeGreaterThan(0)
      const upward = options.filter(
        (next) =>
          next.foundations.flat().length > game.foundations.flat().length,
      )
      const pool = upward.length ? upward : options
      const next = pool[Math.floor(rng() * pool.length)]
      expect(next.moves).toBe(game.moves + 1)
      game = next
    }
    expectConsistent(game)
  }

  for (const draw of [1, 3] as Draw[]) {
    it(`keeps every card accounted for in Draw ${draw === 1 ? 'One' : 'Three'}`, () => {
      for (let seed = 1; seed <= 15; seed++) playOut(draw, seed)
    })
  }
})
