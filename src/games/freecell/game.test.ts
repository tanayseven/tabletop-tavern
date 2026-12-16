import { describe, expect, it } from 'vitest'
import { cardFromCode, cardId, shortName } from './cards'
import { cards, orderedDeal, position } from './fixtures'
import {
  autoMoves,
  dealColumns,
  emptyColumns,
  isOrderedRun,
  isSafe,
  isSettled,
  isValidDeal,
  isWon,
  move,
  newGame,
  runLimit,
  type Game,
  type MoveOutcome,
  type Source,
  type Target,
} from './game'

/** Every column holds one King, so none is empty unless a test says so. */
const BUSY = ['KS', 'KH', 'KD', 'KC', 'QS', 'QH', 'QD', 'QC'].map((c) => [c])

function columnsWith(
  overrides: Readonly<Record<number, readonly string[]>>,
): string[][] {
  return BUSY.map((column, i) => [...(overrides[i] ?? column)])
}

const foot = (column: number, game: Game): Source => ({
  kind: 'column',
  column,
  index: game.columns[column].length - 1,
})
const toColumn = (column: number): Target => ({ kind: 'column', column })
const toCell = (cell: number): Target => ({ kind: 'cell', cell })

function ok(outcome: MoveOutcome): Game {
  if (!outcome.ok) throw new Error(`Refused: ${outcome.reason}`)
  return outcome.game
}

function reason(outcome: MoveOutcome): string {
  if (outcome.ok) throw new Error('Expected the move to be refused')
  return outcome.reason
}

describe('dealing', () => {
  it('lays out eight columns of 7, 7, 7, 7, 6, 6, 6 and 6', () => {
    const game = newGame(dealColumns(1))
    expect(game.columns.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6])
    expect(game.cells).toEqual([null, null, null, null])
    expect(game.foundations).toEqual([0, 0, 0, 0])
    expect(game.moves).toBe(0)
  })

  it('gives the same layout for the same deal number', () => {
    expect(dealColumns(12345)).toEqual(dealColumns(12345))
  })

  it('gives different layouts for different deal numbers', () => {
    expect(dealColumns(1)).not.toEqual(dealColumns(2))
    expect(dealColumns(999_999)).not.toEqual(dealColumns(1_000_000))
  })

  it('pins deal 1, so the shuffle cannot drift between versions', () => {
    // If this fails, every deal number players have written down now opens
    // a different layout -- which the doc promises will never happen.
    expect(dealColumns(1)[0].map(cardId)).toMatchInlineSnapshot(`
      [
        "4D",
        "KC",
        "2H",
        "7S",
        "10H",
        "6C",
        "KH",
      ]
    `)
  })

  it('uses each of the 52 cards exactly once', () => {
    for (const n of [1, 2, 617, 1_000_000]) {
      const ids = dealColumns(n).flat().map(cardId)
      expect(ids).toHaveLength(52)
      expect(new Set(ids).size).toBe(52)
    }
  })

  it('accepts deal numbers from 1 to 1,000,000 only', () => {
    expect(isValidDeal(1)).toBe(true)
    expect(isValidDeal(1_000_000)).toBe(true)
    expect(isValidDeal(0)).toBe(false)
    expect(isValidDeal(1_000_001)).toBe(false)
    expect(isValidDeal(2.5)).toBe(false)
    expect(() => dealColumns(0)).toThrow()
  })

  it('offers four, three or two free cells', () => {
    expect(newGame(dealColumns(1), 3).cells).toHaveLength(3)
    expect(newGame(dealColumns(1), 2).cells).toHaveLength(2)
  })
})

describe('free cells', () => {
  it('takes any card at the foot of a column', () => {
    const game = position({ columns: columnsWith({ 0: ['KS', '9C'] }) })
    const next = ok(move(game, foot(0, game), toCell(0)))
    expect(next.cells[0]).toEqual(cardFromCode('9C'))
    expect(next.columns[0]).toEqual(cards(['KS']))
    expect(next.moves).toBe(1)
  })

  it('refuses a second card, with a reason', () => {
    const game = position({
      columns: columnsWith({}),
      cells: ['9C', null, null, null],
    })
    expect(reason(move(game, foot(1, game), toCell(0)))).toBe(
      'That free cell already holds a card.',
    )
  })

  it('refuses a run of more than one card', () => {
    const game = position({ columns: columnsWith({ 0: ['KS', '9S', '8H'] }) })
    const run: Source = { kind: 'column', column: 0, index: 1 }
    expect(reason(move(game, run, toCell(0)))).toBe(
      'A free cell holds only one card.',
    )
  })

  it('lets a card move from a free cell to the foot of a column', () => {
    const game = position({
      columns: columnsWith({ 1: ['8C'] }),
      cells: ['7H', null, null, null],
    })
    const next = ok(move(game, { kind: 'cell', cell: 0 }, toColumn(1)))
    expect(next.columns[1]).toEqual(cards(['8C', '7H']))
    expect(next.cells[0]).toBeNull()
  })

  it('lets a card move from a free cell to its foundation', () => {
    const game = position({
      columns: columnsWith({}),
      cells: ['2H', null, null, null],
      foundations: [0, 1, 0, 0],
    })
    const next = ok(
      move(game, { kind: 'cell', cell: 0 }, { kind: 'foundation', suit: 1 }),
    )
    expect(next.foundations).toEqual([0, 2, 0, 0])
    expect(next.cells[0]).toBeNull()
  })

  it('lets a card move from one free cell to another', () => {
    const game = position({
      columns: columnsWith({}),
      cells: ['2H', null, null, null],
    })
    const next = ok(move(game, { kind: 'cell', cell: 0 }, toCell(3)))
    expect(next.cells.map((c) => c && shortName(c))).toEqual([
      null,
      null,
      null,
      '2♥',
    ])
  })
})

describe('building on the columns', () => {
  it('puts a card on one rank higher of the opposite colour', () => {
    const game = position({
      columns: columnsWith({ 0: ['KS', '7H'], 1: ['8S'] }),
    })
    const next = ok(move(game, foot(0, game), toColumn(1)))
    expect(next.columns[1]).toEqual(cards(['8S', '7H']))
  })

  it('refuses a card of the same colour, with a reason', () => {
    const game = position({
      columns: columnsWith({ 0: ['KS', '7H'], 1: ['8D'] }),
    })
    expect(reason(move(game, foot(0, game), toColumn(1)))).toMatch(
      /colours must alternate/,
    )
  })

  it('refuses a card of the wrong rank, naming what it needs', () => {
    const game = position({
      columns: columnsWith({ 0: ['KS', '7H'], 1: ['9S'] }),
    })
    expect(reason(move(game, foot(0, game), toColumn(1)))).toBe(
      "7♥ can't go on 9♠: it needs a black 8.",
    )
  })

  it('lets any card, not only a King, into an empty column', () => {
    const game = position({ columns: columnsWith({ 0: ['KS', '9D'], 7: [] }) })
    const next = ok(move(game, foot(0, game), toColumn(7)))
    expect(next.columns[7]).toEqual(cards(['9D']))
  })

  it('refuses a move back into the column the cards came from', () => {
    const game = position({ columns: columnsWith({ 0: ['KS', '9D'] }) })
    expect(reason(move(game, foot(0, game), toColumn(0)))).toMatch(/already/)
  })
})

describe('moving runs', () => {
  const RUN = ['KH', '9S', '8H', '7C']

  it('recognises an ordered run', () => {
    expect(isOrderedRun(cards(['9S', '8H', '7C']))).toBe(true)
    expect(isOrderedRun(cards(['9S', '8S']))).toBe(false)
    expect(isOrderedRun(cards(['9S', '7H']))).toBe(false)
  })

  it('moves an ordered run within the limit as one move', () => {
    const game = position({ columns: columnsWith({ 0: RUN, 1: ['10D'] }) })
    const next = ok(
      move(game, { kind: 'column', column: 0, index: 1 }, toColumn(1)),
    )
    expect(next.columns[1]).toEqual(cards(['10D', '9S', '8H', '7C']))
    expect(next.columns[0]).toEqual(cards(['KH']))
    expect(next.moves).toBe(1)
  })

  it('moves a card from mid-run with only the cards below it', () => {
    const game = position({ columns: columnsWith({ 0: RUN, 2: ['9C'] }) })
    const next = ok(
      move(game, { kind: 'column', column: 0, index: 2 }, toColumn(2)),
    )
    expect(next.columns[2]).toEqual(cards(['9C', '8H', '7C']))
    expect(next.columns[0]).toEqual(cards(['KH', '9S']))
  })

  it('will not pick up cards that are not in order', () => {
    const game = position({
      columns: columnsWith({ 0: ['KH', '9S', '8H', '7H'], 1: ['10D'] }),
    })
    expect(
      reason(move(game, { kind: 'column', column: 0, index: 1 }, toColumn(1))),
    ).toBe("Those cards are not in order, so they can't move together.")
  })

  it('refuses a run longer than the limit, naming the limit', () => {
    const game = position({
      columns: columnsWith({ 0: RUN, 1: ['10D'] }),
      cells: ['2S', '3S', '4S', null],
    })
    expect(runLimit(game, false)).toBe(2)
    expect(
      reason(move(game, { kind: 'column', column: 0, index: 1 }, toColumn(1))),
    ).toBe('Not enough room to move 3 cards: at most 2 can move right now.')
  })

  it('doubles the limit for each empty column', () => {
    const cells = ['2S', '3S', '4S', null]
    const none = position({ columns: columnsWith({}), cells })
    const one = position({ columns: columnsWith({ 7: [] }), cells })
    const two = position({ columns: columnsWith({ 6: [], 7: [] }), cells })
    expect(runLimit(none, false)).toBe(2)
    expect(runLimit(one, false)).toBe(4)
    expect(runLimit(two, false)).toBe(8)

    const game = position({
      columns: columnsWith({
        0: ['KH', 'JS', '10H', '9C', '8D'],
        1: ['QD'],
        7: [],
      }),
      cells,
    })
    const next = ok(
      move(game, { kind: 'column', column: 0, index: 1 }, toColumn(1)),
    )
    expect(next.columns[1]).toHaveLength(5)
  })

  it('gives five with four empty free cells and no empty column', () => {
    expect(runLimit(position({ columns: columnsWith({}) }), false)).toBe(5)
  })

  it('does not count the empty column a run is going into', () => {
    const run = ['KH', 'QD', 'JS', '10H', '9C', '8D', '7S']
    const game = position({ columns: columnsWith({ 0: run, 7: [] }) })
    expect(emptyColumns(game)).toBe(1)
    expect(runLimit(game, true)).toBe(5)

    // Six cards (Q♦ down) are one too many for the empty column...
    expect(
      reason(move(game, { kind: 'column', column: 0, index: 1 }, toColumn(7))),
    ).toBe(
      'Not enough room to move 6 cards into an empty column: at most 5 can move right now.',
    )
    // ...but five (J♠ down) fit.
    const next = ok(
      move(game, { kind: 'column', column: 0, index: 2 }, toColumn(7)),
    )
    expect(next.columns[7]).toEqual(cards(['JS', '10H', '9C', '8D', '7S']))
  })

  it('never sends a run to a foundation', () => {
    const game = position({
      columns: columnsWith({ 0: ['KH', '2S', 'AH'] }),
      foundations: [1, 0, 0, 0],
    })
    expect(
      reason(
        move(
          game,
          { kind: 'column', column: 0, index: 1 },
          { kind: 'foundation', suit: 0 },
        ),
      ),
    ).toBe('Only one card at a time can go to a foundation.')
  })
})

describe('foundations', () => {
  it('takes an Ace on an empty foundation', () => {
    const game = position({ columns: columnsWith({ 0: ['KS', 'AH'] }) })
    const next = ok(move(game, foot(0, game), { kind: 'foundation', suit: 1 }))
    expect(next.foundations).toEqual([0, 1, 0, 0])
  })

  it('accepts only the next card of the same suit, with a reason', () => {
    const game = position({
      columns: columnsWith({ 0: ['KS', '3H'] }),
      foundations: [0, 1, 0, 0],
    })
    expect(
      reason(move(game, foot(0, game), { kind: 'foundation', suit: 1 })),
    ).toBe('The hearts foundation needs the 2♥ next.')
    expect(
      reason(move(game, foot(0, game), { kind: 'foundation', suit: 0 })),
    ).toBe('3♥ belongs on the hearts foundation.')
  })
})

describe('auto-move', () => {
  it('treats Aces and 2s as always safe', () => {
    const game = position({ columns: [] })
    expect(isSafe(game, cardFromCode('AS'))).toBe(true)
    expect(isSafe(game, cardFromCode('2D'))).toBe(true)
    expect(isSafe(game, cardFromCode('3D'))).toBe(false)
  })

  it('needs both opposite-colour foundations one rank below', () => {
    const card = cardFromCode('4S')
    // Spades 3, hearts 3, diamonds 2: diamonds is short.
    expect(
      isSafe(position({ columns: [], foundations: [3, 3, 2, 0] }), card),
    ).toBe(false)
    expect(
      isSafe(position({ columns: [], foundations: [3, 3, 3, 0] }), card),
    ).toBe(true)
  })

  it('sends up a safe card, and whatever that uncovers, in turn', () => {
    const game = position({
      columns: columnsWith({ 0: ['KS', '2D', 'AD'] }),
      cells: ['AS', null, null, null],
    })
    const { game: next, sent } = autoMoves(game)
    expect(sent.map(shortName)).toEqual(['A♦', '2♦', 'A♠'])
    expect(next.foundations).toEqual([1, 0, 2, 0])
    expect(next.cells[0]).toBeNull()
    // Automatic moves are not counted.
    expect(next.moves).toBe(0)
  })

  it('leaves a card that may still be needed in play', () => {
    const game = position({
      columns: columnsWith({ 0: ['KC', '4S'] }),
      foundations: [3, 2, 3, 0],
    })
    expect(autoMoves(game).sent).toEqual([])
  })

  it('still lets that card be sent up by hand', () => {
    const game = position({
      columns: columnsWith({ 0: ['KC', '4S'] }),
      foundations: [3, 2, 3, 0],
    })
    const next = ok(move(game, foot(0, game), { kind: 'foundation', suit: 0 }))
    expect(next.foundations[0]).toBe(4)
  })
})

describe('winning and finishing', () => {
  it('is won once all 52 cards are up', () => {
    expect(
      isWon(position({ columns: [], foundations: [13, 13, 13, 13] })),
    ).toBe(true)
    expect(
      isWon(position({ columns: [], foundations: [13, 13, 13, 12] })),
    ).toBe(false)
  })

  it('finishes a settled deal by auto-move alone', () => {
    const game = newGame(orderedDeal())
    expect(isSettled(game)).toBe(true)
    expect(isWon(autoMoves(game).game)).toBe(true)
  })

  it('does not count a column with a card on a lower one as settled', () => {
    const columns = orderedDeal()
    // The deepest card of the last column to its foot: a King on lower cards.
    columns[7].push(columns[7].shift()!)
    const game = newGame(columns)
    expect(isSettled(game)).toBe(false)
    expect(isWon(autoMoves(game).game)).toBe(false)
  })

  it('finishes every settled position it reaches, from any deal', () => {
    // The doc's claim, checked: once nothing lies on a lower card, the lowest
    // card still needed is always free and safe.
    for (const n of [3, 40, 500]) {
      const columns = dealColumns(n).map((column) =>
        [...column].sort((a, b) => b.rank - a.rank),
      )
      expect(isWon(autoMoves(newGame(columns, 2)).game)).toBe(true)
    }
  })
})

describe('number of free cells', () => {
  it('gives a run limit of four with three free cells', () => {
    expect(
      runLimit(
        position({ columns: columnsWith({}), cells: [null, null, null] }),
        false,
      ),
    ).toBe(4)
  })

  it('gives a run limit of three with two free cells', () => {
    expect(
      runLimit(
        position({ columns: columnsWith({}), cells: [null, null] }),
        false,
      ),
    ).toBe(3)
  })
})
