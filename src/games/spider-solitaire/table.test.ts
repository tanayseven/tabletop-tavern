import { describe, expect, it } from 'vitest'
import { codes, fillerRow, fullRun, layout } from './fixtures'
import type { Game } from './game'
import {
  canUndo,
  clickCard,
  clickEmpty,
  clickStock,
  IDLE,
  isSelected,
  newTable,
  statusText,
  undo,
  type Table,
} from './table'

function table(spec: Parameters<typeof layout>[0]): Table {
  return newTable(layout(spec))
}

/** Clicks applied in order, like a player would. */
function clicks(start: Table, ...steps: ((t: Table) => Table)[]): Table {
  return steps.reduce((t, step) => step(t), start)
}

const card = (column: number, index: number) => (t: Table) =>
  clickCard(t, column, index)

const columnOf = (t: Table, column: number) => codes(t.game.tableau[column])

/** Ten single-card columns that never build on each other, plus a stock. */
function fullTable(stockRows = 1): Game {
  return layout({
    cols: fillerRow('9S').map((code) => [code]),
    stock: Array.from({ length: stockRows }, () => fillerRow('2S')).flat(),
  })
}

describe('selecting', () => {
  it('selects a face-up card with every card on top of it', () => {
    const t = clickCard(table({ cols: [['-3S', '9H', '8H', '7H']] }), 0, 1)
    expect(t.selection).toEqual({ column: 0, index: 1 })
    expect(isSelected(t, 0, 1)).toBe(true)
    expect(isSelected(t, 0, 3)).toBe(true)
    expect(isSelected(t, 0, 0)).toBe(false)
    expect(statusText(t)).toBe(
      'Selected the 9 of hearts and 2 cards on it. Choose a column to move to.',
    )
  })

  it('names a single card on its own', () => {
    const t = clickCard(table({ cols: [['7H']] }), 0, 0)
    expect(statusText(t)).toBe(
      'Selected the 7 of hearts. Choose a column to move to.',
    )
  })

  it('deselects when the selected card is clicked again', () => {
    const t = clicks(table({ cols: [['7H']] }), card(0, 0), card(0, 0))
    expect(t.selection).toBeNull()
    expect(statusText(t)).toBe('Selection cleared.')
  })

  it('selects a different face-up card in the same column instead', () => {
    const t = clicks(
      table({ cols: [['10H', '9H', '8H']] }),
      card(0, 2),
      card(0, 0),
    )
    expect(t.selection).toEqual({ column: 0, index: 0 })
  })

  it('cannot select a face-down card', () => {
    const t = clickCard(table({ cols: [['-4S', '7H']] }), 0, 0)
    expect(t.selection).toBeNull()
    expect(statusText(t)).toBe('Face-down cards cannot be selected.')
  })

  it('refuses a run in mixed suits, saying why', () => {
    const t = clickCard(table({ cols: [['JS', '10S', '9H']] }), 0, 0)
    expect(t.selection).toBeNull()
    expect(statusText(t)).toBe(
      'Only cards of one suit in order can move together: ' +
        'the 10 of spades has the 9 of hearts on it.',
    )
  })

  it('says what to do when an empty column is clicked with nothing selected', () => {
    const t = clickEmpty(table({ cols: [['7H'], []] }), 1)
    expect(statusText(t)).toBe(
      'Column 2 is empty. Select a card first, then choose this column.',
    )
  })
})

describe('moving', () => {
  it('moves the selection onto any card of the target column', () => {
    const t = clicks(
      table({
        cols: [
          ['-2S', '8S'],
          ['-4S', '7H'],
        ],
        suits: 2,
      }),
      card(1, 1),
      card(0, 0),
    )
    expect(columnOf(t, 0)).toEqual(['-2S', '8S', '7H'])
    expect(columnOf(t, 1)).toEqual(['4S'])
    expect(t.game.moves).toBe(1)
    expect(statusText(t)).toBe(
      'Moved the 7 of hearts to column 1. ' +
        'A face-down card in column 2 turned over.',
    )
  })

  it('moves a selected run into an empty column', () => {
    const t = clicks(
      table({ cols: [['10H', '9H', '8H'], []] }),
      card(0, 1),
      (x) => clickEmpty(x, 1),
    )
    expect(columnOf(t, 1)).toEqual(['9H', '8H'])
    expect(statusText(t)).toBe('Moved 2 cards to column 2.')
  })

  it('refuses a bad move, clearing the selection and saying why', () => {
    const t = clicks(
      table({ cols: [['8S'], ['5H']], suits: 2 }),
      card(1, 0),
      card(0, 0),
    )
    expect(t.selection).toBeNull()
    expect(t.game.moves).toBe(0)
    expect(statusText(t)).toBe(
      'A 5 can only go on a 6, of any suit, or into an empty column.',
    )
  })

  it('announces a completed run', () => {
    const t = clicks(
      table({ cols: [['-5H', ...fullRun('S').slice(0, -1)], ['AS']] }),
      card(1, 0),
      card(0, 1),
    )
    expect(columnOf(t, 0)).toEqual(['5H'])
    expect(statusText(t)).toBe(
      'Moved the Ace of spades to column 1. ' +
        'A run of spades is complete and leaves the table (1 of 8).',
    )
  })
})

describe('the stock', () => {
  it('deals a row, counts a move and says how many deals are left', () => {
    const t = clickStock(newTable(fullTable(2)))
    expect(t.game.moves).toBe(1)
    expect(columnOf(t, 0)).toEqual(['9S', '2S'])
    expect(statusText(t)).toBe('Dealt a row of ten. 1 deal left.')
    expect(statusText(clickStock(t))).toBe(
      'Dealt a row of ten. The stock is empty.',
    )
  })

  it('clears any selection first', () => {
    const t = clicks(newTable(fullTable()), card(3, 0), clickStock)
    expect(t.selection).toBeNull()
  })

  it('clears the selection even when the deal is refused', () => {
    const t = clicks(
      table({ cols: [['7H'], []], stock: fillerRow() }),
      card(0, 0),
      clickStock,
    )
    expect(t.selection).toBeNull()
    expect(statusText(t)).toBe(
      'Every column needs at least one card before you can deal.',
    )
  })

  it('does nothing but say so once the stock is gone', () => {
    const empty = clickStock(clickStock(newTable(fullTable(1))))
    expect(empty.game.moves).toBe(1)
    expect(statusText(empty)).toBe('No deals are left in the stock.')
  })
})

describe('undo', () => {
  it('is unavailable at the start of the deal', () => {
    const t = newTable(fullTable())
    expect(canUndo(t)).toBe(false)
    expect(undo(t)).toBe(t)
  })

  it('reverses a move, turns back down the card it uncovered, and takes the counter back', () => {
    const start = table({ cols: [['8S'], ['-4S', '7H']], suits: 2 })
    const moved = clicks(start, card(1, 1), card(0, 0))
    expect(canUndo(moved)).toBe(true)
    const back = undo(moved)
    expect(columnOf(back, 0)).toEqual(['8S'])
    expect(columnOf(back, 1)).toEqual(['-4S', '7H'])
    expect(back.game.moves).toBe(0)
    expect(statusText(back)).toBe('Took back the last move.')
    expect(canUndo(back)).toBe(false)
  })

  it('reverses a deal from the stock, returning the ten cards', () => {
    const start = newTable(fullTable())
    const back = undo(clickStock(start))
    expect(back.game).toBe(start.game)
    expect(back.game.stock).toHaveLength(10)
  })

  it('puts a completed run back on the table', () => {
    const start = table({
      cols: [['-5H', ...fullRun('S').slice(0, -1)], ['AS']],
    })
    const done = clicks(start, card(1, 0), card(0, 0))
    expect(done.game.completed).toEqual([0])
    const back = undo(done)
    expect(back.game.completed).toEqual([])
    expect(columnOf(back, 0)).toHaveLength(13)
    expect(columnOf(back, 0)[0]).toBe('-5H')
    expect(columnOf(back, 1)).toEqual(['AS'])
  })

  it('can be repeated back to the deal', () => {
    let t = newTable(fullTable(3))
    t = clickStock(clickStock(clickStock(t)))
    expect(t.game.moves).toBe(3)
    t = undo(undo(undo(t)))
    expect(t.game.moves).toBe(0)
    expect(canUndo(t)).toBe(false)
  })
})

describe('winning', () => {
  const won = () =>
    clicks(
      table({
        cols: [fullRun('S').slice(0, -1), ['AS']],
        completed: [0, 0, 0, 0, 0, 0, 0],
      }),
      card(1, 0),
      card(0, 0),
    )

  it('announces the win and the number of moves', () => {
    expect(statusText(won())).toBe(
      'All eight runs are complete. You won in 1 move.',
    )
  })

  it('makes undo unavailable and ignores further clicks', () => {
    const t = won()
    expect(canUndo(t)).toBe(false)
    expect(undo(t)).toBe(t)
    expect(clickStock(t)).toBe(t)
    expect(clickEmpty(t, 0)).toBe(t)
  })
})

describe('status line', () => {
  it('starts with what to do', () => {
    expect(statusText(newTable(fullTable()))).toBe(IDLE)
  })
})
