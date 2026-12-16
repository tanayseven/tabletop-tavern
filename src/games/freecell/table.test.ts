import { describe, expect, it } from 'vitest'
import { shortName } from './cards'
import { fixedDeal, orderedDeal } from './fixtures'
import { cardsUp, dealColumns, fitsFoundation, isWon } from './game'
import {
  canUndo,
  cellCount,
  clickCell,
  clickColumn,
  clickFoundation,
  isSelected,
  newTable,
  restart,
  setAuto,
  statusText,
  undo,
  withCellCount,
  type Table,
} from './table'

/**
 * The prepared deals are the design doc's test cases. Columns are numbered
 * from 0 here and from 1 on screen.
 */

/** Column 8 holds all four Aces and two 2s: auto-move clears it at the deal. */
const EMPTY8 = { 7: ['2H', '2D', 'AD', 'AH', '2C', 'AC'] }
/** A♦ goes up at the deal; moving 9♣ onto 10♥ then uncovers 2♦. */
const AUTO_2D = { 0: ['2D', '9C'], 1: ['10H'], 2: ['AD'] }

function footIndex(table: Table, column: number): number {
  return table.game.columns[column].length - 1
}

/** Clicks the foot of `from`, then anywhere in column `to`. */
function columnToColumn(table: Table, from: number, to: number): Table {
  const picked = clickColumn(table, from, footIndex(table, from))
  return clickColumn(picked, to, footIndex(picked, to))
}

function footToCell(table: Table, from: number, cell: number): Table {
  return clickCell(clickColumn(table, from, footIndex(table, from)), cell)
}

function footName(table: Table, column: number): string {
  const cards = table.game.columns[column]
  return shortName(cards[cards.length - 1])
}

describe('the deal', () => {
  it('sends up safe cards showing at the deal straight away', () => {
    const table = newTable(fixedDeal(EMPTY8))
    expect(table.game.columns[7]).toEqual([])
    expect(table.game.foundations).toEqual([0, 2, 2, 2])
    expect(statusText(table)).toMatch(/went up on their own/)
    // Part of the deal, so there is nothing to undo.
    expect(canUndo(table)).toBe(false)
  })

  it('leaves them down with auto-move off', () => {
    const table = newTable(fixedDeal(EMPTY8), { auto: false })
    expect(table.game.columns[7]).toHaveLength(6)
    expect(cardsUp(table.game)).toBe(0)
  })

  it('names the deal number on the status line', () => {
    const table = newTable(dealColumns(42), { deal: 42 })
    expect(statusText(table)).toMatch(/^Deal 42\./)
  })
})

describe('free cells', () => {
  it('refuses a card into an occupied free cell, with a reason', () => {
    let table = newTable(fixedDeal({ 0: ['9C'], 2: ['QH'] }))
    table = footToCell(table, 0, 0)
    expect(table.game.cells[0] && shortName(table.game.cells[0])).toBe('9♣')

    table = footToCell(table, 2, 0)
    expect(statusText(table)).toBe('That free cell already holds a card.')
    expect(table.game.moves).toBe(1)
    expect(table.selection).toBeNull()
  })

  it('selects a card in a free cell, then moves it onto a column', () => {
    let table = newTable(fixedDeal({ 0: ['7H'], 1: ['8C'] }))
    table = footToCell(table, 0, 0)
    table = clickCell(table, 0)
    expect(isSelected(table, { kind: 'cell', cell: 0 })).toBe(true)
    table = clickColumn(table, 1, footIndex(table, 1))
    expect(footName(table, 1)).toBe('7♥')
    expect(table.game.cells[0]).toBeNull()
  })

  it('says to select a card first when an empty free cell is clicked', () => {
    const table = clickCell(newTable(fixedDeal({})), 0)
    expect(statusText(table)).toBe('Select a card first.')
  })
})

describe('selecting', () => {
  const RUN = { 0: ['9S', '8H', '7C'], 1: ['10D'] }

  it('selects a card with every card below it', () => {
    const table = clickColumn(newTable(fixedDeal(RUN)), 0, 4)
    expect(isSelected(table, { kind: 'column', column: 0, index: 4 })).toBe(
      true,
    )
    expect(isSelected(table, { kind: 'column', column: 0, index: 6 })).toBe(
      true,
    )
    expect(isSelected(table, { kind: 'column', column: 0, index: 3 })).toBe(
      false,
    )
    expect(statusText(table)).toBe('Selected 3 cards, 9♠ down to 7♣.')
  })

  it('moves a selected run with a click anywhere in the target column', () => {
    let table = clickColumn(newTable(fixedDeal(RUN)), 0, 4)
    table = clickColumn(table, 1, 0) // the deepest card of column 2
    expect(table.game.columns[1].slice(-4).map(shortName)).toEqual([
      '10♦',
      '9♠',
      '8♥',
      '7♣',
    ])
    expect(table.game.moves).toBe(1)
  })

  it('refuses to pick up cards that are not in order, with a reason', () => {
    const table = clickColumn(
      newTable(fixedDeal({ 0: ['9S', '8H', '7H'] })),
      0,
      4,
    )
    expect(table.selection).toBeNull()
    expect(statusText(table)).toBe(
      "Those cards are not in order, so they can't move together.",
    )
  })

  it('changes the selection to another card in the same column', () => {
    let table = clickColumn(newTable(fixedDeal(RUN)), 0, 4)
    table = clickColumn(table, 0, 5)
    expect(table.selection).toEqual({ kind: 'column', column: 0, index: 5 })
  })

  it('clears the selection and says why when a move is refused', () => {
    let table = newTable(fixedDeal({ 0: ['7H'], 1: ['8D'] }))
    table = columnToColumn(table, 0, 1)
    expect(table.selection).toBeNull()
    expect(statusText(table)).toMatch(/colours must alternate/)
    expect(table.game.moves).toBe(0)
  })
})

describe('foundations', () => {
  it('keeps cards on a foundation there', () => {
    let table = newTable(fixedDeal({ 0: ['AH'], 1: ['2C'] }), { auto: false })
    table = clickFoundation(clickColumn(table, 0, 6), 1)
    expect(table.game.foundations[1]).toBe(1)

    table = clickFoundation(table, 1)
    expect(statusText(table)).toBe('Cards on a foundation stay there.')
    expect(table.selection).toBeNull()

    // The next click just selects 2♣.
    table = clickColumn(table, 1, 6)
    expect(table.selection).toEqual({ kind: 'column', column: 1, index: 6 })
    expect(table.game.foundations[1]).toBe(1)
  })
})

describe('auto-move', () => {
  it('sends up a safe card uncovered by a move, without counting it', () => {
    let table = newTable(fixedDeal(AUTO_2D))
    expect(table.game.foundations[2]).toBe(1) // A♦ at the deal
    table = columnToColumn(table, 0, 1)
    expect(table.game.foundations[2]).toBe(2)
    expect(table.game.moves).toBe(1)
    expect(statusText(table)).toBe(
      '9♣ moved to column 2. 2♦ went up on its own.',
    )
  })

  it('does nothing on its own while it is off', () => {
    let table = newTable(fixedDeal(AUTO_2D), { auto: false })
    table = columnToColumn(table, 0, 1)
    expect(cardsUp(table.game)).toBe(0)
  })

  it('applies at once when it is turned back on', () => {
    let table = newTable(fixedDeal(AUTO_2D), { auto: false })
    table = columnToColumn(table, 0, 1)
    table = setAuto(table, true)
    expect(table.game.foundations[2]).toBe(2)
    expect(statusText(table)).toBe(
      'Auto-move is on. A♦, 2♦ went up on their own.',
    )
    expect(table.game.moves).toBe(1)
  })

  it('holds back a card that may still be needed, which can go by hand', () => {
    // Spades to 3, hearts to 2, diamonds to 3: 4♠ fits, but a red 3 might
    // still need it, so it waits.
    let table = newTable(
      fixedDeal({
        0: ['AS'],
        1: ['2S'],
        2: ['3S'],
        3: ['AH'],
        4: ['2H'],
        5: ['4S', 'AD'],
        6: ['2D'],
        7: ['3D'],
      }),
      { auto: false },
    )
    // Auto-move sends the Aces, 2s and 3♠ up; 3♦ isn't safe (clubs are
    // empty), so it goes up by hand.
    table = setAuto(table, true)
    table = clickColumn(clickColumn(table, 7, 5), 7, 5)
    expect(table.game.foundations).toEqual([3, 2, 3, 0])
    expect(footName(table, 5)).toBe('4♠')

    // Clicking it twice sends it up by hand.
    const index = footIndex(table, 5)
    table = clickColumn(clickColumn(table, 5, index), 5, index)
    expect(table.game.foundations[0]).toBe(4)
    expect(table.game.moves).toBe(2)
  })
})

describe('clicking a selected card again', () => {
  it('sends it to its foundation if it fits', () => {
    let table = newTable(fixedDeal({ 0: ['AC'] }), { auto: false })
    table = clickColumn(clickColumn(table, 0, 6), 0, 6)
    expect(table.game.foundations[3]).toBe(1)
    expect(statusText(table)).toBe('A♣ went up to its foundation.')
  })

  it('otherwise sends it to the first empty free cell', () => {
    let table = newTable(fixedDeal({ 0: ['9C'] }))
    table = footToCell(table, 0, 0)
    table = clickColumn(table, 1, 6)
    table = clickColumn(table, 1, 6)
    expect(table.game.cells.map((c) => c && shortName(c))).toEqual([
      '9♣',
      shortName(fixedDeal({ 0: ['9C'] })[1][6]),
      null,
      null,
    ])
  })

  it('deselects it with a reason when there is no room anywhere', () => {
    let table = newTable(
      fixedDeal({ 0: ['9C'], 1: ['9D'], 2: ['QH'], 3: ['QS'], 4: ['KD'] }),
    )
    for (const column of [0, 1, 2, 3]) {
      table = footToCell(table, column, column)
    }
    table = clickColumn(clickColumn(table, 4, 5), 4, 5)
    expect(table.selection).toBeNull()
    expect(table.game.moves).toBe(4)
    expect(statusText(table)).toBe(
      "No room for K♦: it can't go up yet and every free cell is full.",
    )
  })

  it('just deselects a run', () => {
    let table = newTable(fixedDeal({ 0: ['9S', '8H', '7C'] }))
    table = clickColumn(clickColumn(table, 0, 4), 0, 4)
    expect(table.selection).toBeNull()
    expect(statusText(table)).toBe('Deselected.')
    expect(table.game.moves).toBe(0)
  })
})

describe('undo, restart and the move counter', () => {
  it('reverses the last move and takes the counter back', () => {
    const start = newTable(fixedDeal({ 0: ['9C'] }))
    const table = undo(footToCell(start, 0, 0))
    expect(table.game).toEqual(start.game)
    expect(table.game.moves).toBe(0)
  })

  it('also reverses the automatic moves that followed', () => {
    const start = newTable(fixedDeal(AUTO_2D))
    const moved = columnToColumn(start, 0, 1)
    expect(moved.game.foundations[2]).toBe(2)
    const table = undo(moved)
    expect(table.game.foundations[2]).toBe(1)
    expect(footName(table, 0)).toBe('9♣')
  })

  it('goes back to the deal and no further', () => {
    const start = newTable(fixedDeal({ 0: ['9C'], 1: ['9D'] }))
    let table = footToCell(footToCell(start, 0, 0), 1, 1)
    table = undo(undo(table))
    expect(table.game).toEqual(start.game)
    expect(canUndo(table)).toBe(false)
    expect(undo(table)).toBe(table)
  })

  it('restarts the deal with the counter at zero and the settings kept', () => {
    const start = newTable(fixedDeal({ 0: ['9C'] }), { cellCount: 3 })
    const table = restart(footToCell(start, 0, 0))
    expect(table.game).toEqual(start.game)
    expect(cellCount(table)).toBe(3)
    expect(canUndo(table)).toBe(false)
  })
})

describe('winning and finishing', () => {
  it('wins on the 52nd card, announcing the moves', () => {
    let table = newTable(orderedDeal(), { auto: false })
    while (!isWon(table.game)) {
      const column = table.game.columns.findIndex(
        (c) => c.length > 0 && fitsFoundation(table.game, c[c.length - 1]),
      )
      const index = footIndex(table, column)
      table = clickColumn(clickColumn(table, column, index), column, index)
    }
    expect(table.game.moves).toBe(52)
    expect(statusText(table)).toBe('You won in 52 moves!')
    expect(canUndo(table)).toBe(false)
    // Nothing more can be clicked.
    expect(clickColumn(table, 0, null)).toBe(table)
  })

  it('finishes itself once no card lies on a lower one', () => {
    const columns = orderedDeal()
    columns[7].push(columns[7].shift()!) // Q♣ on top of lower cards
    let table = newTable(columns)
    expect(isWon(table.game)).toBe(false)
    expect(footName(table, 7)).toBe('Q♣')

    table = footToCell(table, 7, 0)
    expect(isWon(table.game)).toBe(true)
    expect(statusText(table)).toBe('You won in 1 move!')
  })

  it('does not finish itself while a card lies on a lower one', () => {
    const columns = orderedDeal()
    columns[7].push(columns[7].shift()!)
    const table = newTable(columns)
    expect(isWon(table.game)).toBe(false)
    expect(cardsUp(table.game)).toBeLessThan(52)
  })
})

describe('number of free cells', () => {
  it('limits a run to four with three free cells', () => {
    let table = newTable(
      fixedDeal({ 0: ['JC', '10H', '9S', '8D', '7C'], 1: ['QH'] }),
      { cellCount: 3 },
    )
    expect(table.game.cells).toHaveLength(3)
    table = clickColumn(clickColumn(table, 0, 2), 1, 6)
    expect(statusText(table)).toMatch(/at most 4 can move right now/)
  })

  it('limits a run to three with two free cells', () => {
    let table = newTable(
      fixedDeal({ 0: ['JC', '10H', '9S', '8D', '7C'], 1: ['QH'] }),
      { cellCount: 2 },
    )
    table = clickColumn(clickColumn(table, 0, 2), 1, 6)
    expect(statusText(table)).toMatch(/at most 3 can move right now/)
  })

  it('starts the same deal again when the number changes', () => {
    const start = newTable(dealColumns(7), { deal: 7 })
    const moved = footToCell(footToCell(start, 0, 0), 1, 1)
    const table = withCellCount(moved, 3)
    expect(table.game.cells).toEqual([null, null, null])
    expect(table.game.columns).toEqual(start.game.columns)
    expect(table.game.moves).toBe(0)
    expect(table.deal).toBe(7)
  })
})
