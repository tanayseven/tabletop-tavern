import { describe, expect, it } from 'vitest'
import type { Card } from './cards'
import { codes, fillerRow, fullRun, layout } from './fixtures'
import { seededLcg } from '../shared/testing'
import {
  COLUMN_COUNT,
  deal,
  dealError,
  dealRow,
  dealsLeft,
  isWon,
  move,
  pickUpError,
  type Game,
} from './game'

/** Every card in the game, wherever it is. */
function allCards(game: Game): Card[] {
  return [...game.tableau.flat(), ...game.stock]
}

/** The outcome's game, failing the test if the move was refused. */
function moved(outcome: ReturnType<typeof move>): Game {
  if (!outcome.ok) throw new Error(`Refused: ${outcome.reason}`)
  return outcome.game
}

function refusal(outcome: { ok: boolean; reason?: string }): string {
  if (outcome.ok) throw new Error('Expected a refusal')
  return outcome.reason ?? ''
}

describe('deal', () => {
  it('puts six cards in the first four columns and five in the other six', () => {
    const game = deal(1, seededLcg(1))
    expect(game.tableau.map((column) => column.length)).toEqual([
      6, 6, 6, 6, 5, 5, 5, 5, 5, 5,
    ])
  })

  it('leaves only the last card of each column face up', () => {
    const game = deal(4, seededLcg(2))
    for (const column of game.tableau) {
      expect(column.map((card) => card.faceUp)).toEqual([
        ...Array<boolean>(column.length - 1).fill(false),
        true,
      ])
    }
  })

  it('leaves 50 cards in the stock: five deals of ten', () => {
    const game = deal(2, seededLcg(3))
    expect(game.stock).toHaveLength(50)
    expect(dealsLeft(game)).toBe(5)
    expect(game.stock.every((card) => !card.faceUp)).toBe(true)
  })

  it('uses each of the 104 cards exactly once', () => {
    for (const suits of [1, 2, 4] as const) {
      const ids = allCards(deal(suits, seededLcg(suits))).map((card) => card.id)
      expect(ids).toHaveLength(104)
      expect(new Set(ids).size).toBe(104)
    }
  })

  it('starts with no moves and no completed runs', () => {
    const game = deal(1, seededLcg(4))
    expect(game.moves).toBe(0)
    expect(game.completed).toEqual([])
    expect(isWon(game)).toBe(false)
  })

  it('is reproducible from the same random numbers', () => {
    expect(deal(4, seededLcg(9))).toEqual(deal(4, seededLcg(9)))
    expect(deal(4, seededLcg(9))).not.toEqual(deal(4, seededLcg(10)))
  })
})

describe('suits', () => {
  const suitsIn = (game: Game) =>
    [...new Set(allCards(game).map((card) => card.suit))].sort()

  it('one suit deals only spades', () => {
    expect(suitsIn(deal(1, seededLcg(5)))).toEqual([0])
  })

  it('two suits deals only spades and hearts', () => {
    expect(suitsIn(deal(2, seededLcg(5)))).toEqual([0, 1])
  })

  it('four suits deals all four suits', () => {
    expect(suitsIn(deal(4, seededLcg(5)))).toEqual([0, 1, 2, 3])
  })
})

describe('building and moving', () => {
  it('puts a card on one rank higher of a different suit', () => {
    const game = layout({ cols: [['8S'], ['7H']], suits: 2 })
    const after = moved(move(game, 1, 0, 0))
    expect(codes(after.tableau[0])).toEqual(['8S', '7H'])
    expect(after.tableau[1]).toEqual([])
    expect(after.moves).toBe(1)
  })

  it('refuses a card of the wrong rank, with a reason', () => {
    const game = layout({ cols: [['8S'], ['5H']], suits: 2 })
    expect(refusal(move(game, 1, 0, 0))).toBe(
      'A 5 can only go on a 6, of any suit, or into an empty column.',
    )
    expect(refusal(move(layout({ cols: [['10S'], ['7S']] }), 1, 0, 0))).toBe(
      'A 7 can only go on an 8, of any suit, or into an empty column.',
    )
  })

  it('moves a run of one suit together', () => {
    const game = layout({ cols: [['10S'], ['-3S', '9H', '8H', '7H']] })
    const after = moved(move(game, 1, 1, 0))
    expect(codes(after.tableau[0])).toEqual(['10S', '9H', '8H', '7H'])
    expect(codes(after.tableau[1])).toEqual(['3S'])
    expect(after.moves).toBe(1)
  })

  it('moves part of a run from the middle', () => {
    const game = layout({ cols: [['9C'], ['10H', '9H', '8H', '7H']] })
    const after = moved(move(game, 1, 2, 0))
    expect(codes(after.tableau[0])).toEqual(['9C', '8H', '7H'])
    expect(codes(after.tableau[1])).toEqual(['10H', '9H'])
  })

  it('refuses to pick up a run in mixed suits, with a reason', () => {
    const game = layout({ cols: [['10C'], ['JS', '10S', '9H']] })
    const reason =
      'Only cards of one suit in order can move together: ' +
      'the 10 of spades has the 9 of hearts on it.'
    expect(pickUpError(game, 1, 0)).toBe(reason)
    expect(refusal(move(game, 1, 1, 0))).toBe(reason)
    // The 9 alone is fine.
    expect(pickUpError(game, 1, 2)).toBeNull()
  })

  it('refuses to pick up cards that are out of order', () => {
    const game = layout({ cols: [['9S', '7S']] })
    expect(pickUpError(game, 0, 0)).toMatch(/^Only cards of one suit in order/)
  })

  it('puts any card, not only a King, into an empty column', () => {
    const game = layout({ cols: [[], ['-2S', '5H']], suits: 2 })
    const after = moved(move(game, 1, 1, 0))
    expect(codes(after.tableau[0])).toEqual(['5H'])
  })

  it('lets nothing go on an Ace', () => {
    const game = layout({ cols: [['AS'], ['KS']] })
    expect(refusal(move(game, 1, 0, 0))).toBe('Nothing can go on an Ace.')
  })

  it('sends a King only into an empty column', () => {
    const game = layout({ cols: [['5S'], ['KS']] })
    expect(refusal(move(game, 1, 0, 0))).toBe(
      'A King can only go into an empty column.',
    )
  })

  it('turns face up a face-down card it uncovers', () => {
    const game = layout({ cols: [['8S'], ['-4S', '-QS', '7S']] })
    const outcome = move(game, 1, 2, 0)
    expect(outcome.ok && outcome.flipped).toBe(true)
    expect(codes(moved(outcome).tableau[1])).toEqual(['-4S', 'QS'])
  })

  it('refuses to move a face-down card', () => {
    const game = layout({ cols: [['8S'], ['-7S', '3S']] })
    expect(refusal(move(game, 1, 0, 0))).toBe(
      'Face-down cards cannot be moved.',
    )
  })

  it('leaves the game it was given untouched', () => {
    const game = layout({ cols: [['8S'], ['-4S', '7S']] })
    const before = JSON.stringify(game)
    moved(move(game, 1, 1, 0))
    expect(JSON.stringify(game)).toBe(before)
  })
})

describe('dealing from the stock', () => {
  const tenColumns = fillerRow('9S').map((code) => [code])

  it('puts one face-up card on every column and counts as a move', () => {
    const game = layout({ cols: tenColumns, stock: fillerRow('2S') })
    const outcome = dealRow(game)
    if (!outcome.ok) throw new Error(outcome.reason)
    for (let c = 0; c < COLUMN_COUNT; c++) {
      expect(codes(outcome.game.tableau[c])).toEqual(['9S', '2S'])
    }
    expect(outcome.game.stock).toEqual([])
    expect(outcome.game.moves).toBe(1)
  })

  it('deals the stock in order, first card to the first column', () => {
    const row = ['AS', '2S', '3S', '4S', '5S', '6S', '7S', '8S', '9S', '10S']
    const outcome = dealRow(layout({ cols: tenColumns, stock: row }))
    if (!outcome.ok) throw new Error(outcome.reason)
    expect(outcome.game.tableau.map((column) => codes(column)[1])).toEqual(row)
  })

  it('is refused while any column is empty, with a reason', () => {
    const cols = tenColumns.map((column, c) => (c === 6 ? [] : column))
    const game = layout({ cols, stock: fillerRow() })
    expect(refusal(dealRow(game))).toBe(
      'Every column needs at least one card before you can deal.',
    )
  })

  it('is allowed whether or not other moves are available', () => {
    // The 9H could go on the 10S, but dealing is still the player's choice.
    const cols = [['10S'], ['9H'], ...tenColumns.slice(2)]
    expect(dealError(layout({ cols, stock: fillerRow(), suits: 2 }))).toBe(null)
  })

  it('runs out after the fifth deal', () => {
    let game = deal(1, seededLcg(6))
    for (let n = 0; n < 5; n++) {
      const outcome = dealRow(game)
      if (!outcome.ok) throw new Error(outcome.reason)
      game = outcome.game
    }
    expect(game.stock).toEqual([])
    expect(dealsLeft(game)).toBe(0)
    expect(game.moves).toBe(5)
    expect(refusal(dealRow(game))).toBe('No deals are left in the stock.')
  })
})

describe('completing runs', () => {
  it('takes a King-to-Ace run of one suit off the table, turning up the card under it', () => {
    const run = fullRun('S')
    const game = layout({
      cols: [['-5H', ...run.slice(0, -1)], ['AS']],
      suits: 2,
    })
    const outcome = move(game, 1, 0, 0)
    expect(outcome.ok && outcome.runs).toEqual([0])
    const after = moved(outcome)
    expect(codes(after.tableau[0])).toEqual(['5H'])
    expect(after.completed).toEqual([0])
  })

  it('leaves a King-to-Ace sequence in mixed suits on the table', () => {
    const mixed = [...fullRun('S').slice(0, 6), ...fullRun('H').slice(6, -1)]
    const game = layout({ cols: [mixed, ['AH']], suits: 2 })
    const after = moved(move(game, 1, 0, 0))
    expect(after.tableau[0]).toHaveLength(13)
    expect(after.completed).toEqual([])
  })

  it('completes a run when the whole run is moved onto a bare King', () => {
    // Moving Q..A of hearts onto the K of hearts finishes it in one go.
    const game = layout({
      cols: [['KH'], ['-3S', ...fullRun('H').slice(1)]],
      suits: 2,
    })
    const after = moved(move(game, 1, 1, 0))
    expect(after.tableau[0]).toEqual([])
    expect(codes(after.tableau[1])).toEqual(['3S'])
    expect(after.completed).toEqual([1])
  })

  it('removes a run finished by a deal from the stock', () => {
    const cols = [
      ['-7D', ...fullRun('C').slice(0, -1)],
      ...fillerRow('9S')
        .slice(1)
        .map((code) => [code]),
    ]
    const stock = ['AC', ...fillerRow('3S').slice(1)]
    const outcome = dealRow(layout({ cols, stock, suits: 4 }))
    if (!outcome.ok) throw new Error(outcome.reason)
    expect(outcome.runs).toEqual([3])
    expect(codes(outcome.game.tableau[0])).toEqual(['7D'])
    expect(outcome.game.completed).toEqual([3])
  })

  it('removes more than one run finished by a single deal', () => {
    const almost = (suit: 'S' | 'H') => fullRun(suit).slice(0, -1)
    const cols = [
      almost('S'),
      almost('H'),
      ...fillerRow('9S')
        .slice(2)
        .map((code) => [code]),
    ]
    const stock = ['AS', 'AH', ...fillerRow('3S').slice(2)]
    const outcome = dealRow(layout({ cols, stock, suits: 2 }))
    if (!outcome.ok) throw new Error(outcome.reason)
    expect(outcome.runs).toEqual([0, 1])
    expect(outcome.game.tableau[0]).toEqual([])
    expect(outcome.game.tableau[1]).toEqual([])
  })
})

describe('winning', () => {
  const lastRun = () =>
    layout({
      cols: [fullRun('S').slice(0, -1), ['AS']],
      completed: [0, 0, 0, 0, 0, 0, 0],
    })

  it('is won when the eighth run leaves the table', () => {
    const game = lastRun()
    expect(isWon(game)).toBe(false)
    const after = moved(move(game, 1, 0, 0))
    expect(after.completed).toHaveLength(8)
    expect(after.tableau.every((column) => column.length === 0)).toBe(true)
    expect(isWon(after)).toBe(true)
  })

  it('refuses every move and deal once won', () => {
    const after = moved(move(lastRun(), 1, 0, 0))
    expect(move(after, 0, 0, 1).ok).toBe(false)
    expect(dealRow(after).ok).toBe(false)
  })
})

describe('random play', () => {
  /** Every legal move between columns, as [from, index, to]. */
  function legalMoves(game: Game): [number, number, number][] {
    const found: [number, number, number][] = []
    game.tableau.forEach((column, from) => {
      column.forEach((_, index) => {
        if (pickUpError(game, from, index)) return
        for (let to = 0; to < COLUMN_COUNT; to++) {
          if (move(game, from, index, to).ok) found.push([from, index, to])
        }
      })
    })
    return found
  }

  it.each([1, 2, 4] as const)(
    'keeps all 104 cards accounted for through a long %i-suit game',
    (suits) => {
      const rng = seededLcg(suits * 31)
      let game = deal(suits, rng)
      for (let step = 0; step < 400 && !isWon(game); step++) {
        const options = legalMoves(game)
        const dealOk = dealError(game) === null
        if (options.length === 0 && !dealOk) break
        if (options.length === 0 || (dealOk && rng() < 0.05)) {
          const outcome = dealRow(game)
          if (!outcome.ok) throw new Error(outcome.reason)
          game = outcome.game
        } else {
          const [from, index, to] = options[Math.floor(rng() * options.length)]
          game = moved(move(game, from, index, to))
        }

        const onTable = allCards(game).length
        expect(onTable + game.completed.length * 13).toBe(104)
        for (const column of game.tableau) {
          // A column never ends face down: uncovered cards always turn up.
          if (column.length > 0) expect(column.at(-1)!.faceUp).toBe(true)
        }
      }
    },
  )
})
