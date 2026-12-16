import { describe, expect, it } from 'vitest'
import { cardFromCode, cardId, type Card } from './cards'
import { deal, gameOf, isWon, type Draw } from './game'
import {
  canUndo,
  clickColumn,
  clickFoundation,
  clickStock,
  clickWaste,
  finishOne,
  isBusy,
  isSelected,
  newTable,
  statusText,
  undo,
  type Table,
} from './table'

const cards = (codes: readonly string[]): Card[] => codes.map(cardFromCode)

/** As in `game.test.ts`: stock and waste bottom first, last is the top. */
function table(spec: {
  stock?: string[]
  waste?: string[]
  found?: Partial<Record<'S' | 'H' | 'D' | 'C', number>>
  cols?: string[][]
  draw?: Draw
}): Table {
  const found = spec.found ?? {}
  return newTable(
    gameOf({
      stock: cards(spec.stock ?? []),
      waste: cards(spec.waste ?? []),
      foundations: { 0: found.S, 1: found.H, 2: found.D, 3: found.C },
      tableau: (spec.cols ?? []).map(cards),
      draw: spec.draw,
    }),
  )
}

function codes(pile: readonly Card[]): string[] {
  return pile.map((card) => (card.faceUp ? '' : '-') + cardId(card))
}

const columnOf = (t: Table, column: number) => codes(t.game.tableau[column])

/** Clicks applied in order, like a player would. */
function clicks(start: Table, ...steps: ((t: Table) => Table)[]): Table {
  return steps.reduce((t, step) => step(t), start)
}

const col = (column: number, index: number | null) => (t: Table) =>
  clickColumn(t, column, index)
const found = (suit: 0 | 1 | 2 | 3) => (t: Table) => clickFoundation(t, suit)

describe('selecting and placing', () => {
  const build = table({
    cols: [
      ['-4D', '8C'],
      ['-9S', '7H'],
      ['-JD', '7S'],
      ['-3C', 'JS'],
    ],
  })

  it('selects a card, then moves it to the column clicked next', () => {
    const selected = clickColumn(build, 1, 1)
    expect(selected.selection).toEqual({ kind: 'tableau', column: 1, index: 1 })
    expect(statusText(selected)).toMatch(/^Selected 7♥/)

    const after = clickColumn(selected, 0, 1)
    expect(columnOf(after, 0)).toEqual(['-4D', '8C', '7H'])
    expect(columnOf(after, 1)).toEqual(['9S'])
    expect(after.selection).toBeNull()
    expect(after.game.moves).toBe(1)
  })

  it('treats any card of the target column as the target', () => {
    // Clicking the face-down 4♦ under 8♣ still means "this column".
    const after = clicks(build, col(1, 1), col(0, 0))
    expect(columnOf(after, 0)).toEqual(['-4D', '8C', '7H'])
  })

  it('refuses a same-colour move, clears the selection, and says why', () => {
    const after = clicks(build, col(2, 1), col(0, 1))
    expect(after.game).toBe(build.game)
    expect(after.selection).toBeNull()
    expect(statusText(after)).toBe(
      "7♠ can't go on 8♣: it needs the opposite colour.",
    )
  })

  it('refuses a wrong-rank move and says why', () => {
    const after = clicks(build, col(1, 1), col(3, 1))
    expect(statusText(after)).toMatch(/needs a card one rank higher/)
  })

  it('deselects a card clicked again that cannot go up', () => {
    const after = clicks(build, col(1, 1), col(1, 1))
    expect(after.selection).toBeNull()
    expect(after.game).toBe(build.game)
    expect(statusText(after)).toBe('Deselected.')
  })

  it('switches the selection to another card in the same column', () => {
    const t = table({ cols: [['-5C', '8H', '7C', '6D']] })
    const after = clicks(t, col(0, 3), col(0, 1))
    expect(after.selection).toEqual({ kind: 'tableau', column: 0, index: 1 })
    expect(statusText(after)).toBe(
      'Selected 8♥ and 2 cards on it — choose where they go.',
    )
  })

  it('will not select a face-down card', () => {
    const t = table({ cols: [['-JH', '-2S', '4C'], ['5D']] })
    const after = clickColumn(t, 0, 1)
    expect(after.selection).toBeNull()
    expect(statusText(after)).toBe('That card is face down.')
  })

  it('moves a selected run onto another column as one', () => {
    const t = table({ cols: [['9S'], ['-5C', '8H', '7C', '6D'], ['JH']] })
    const after = clicks(t, col(1, 1), col(0, 0))
    expect(columnOf(after, 0)).toEqual(['9S', '8H', '7C', '6D'])
    expect(columnOf(after, 1)).toEqual(['5C'])
  })

  it('places a King in an empty column by clicking the space', () => {
    const t = table({ cols: [[], ['-3D', '-6C', 'KD'], ['QC']] })
    const after = clicks(t, col(1, 2), col(0, null))
    expect(columnOf(after, 0)).toEqual(['KD'])
    expect(columnOf(after, 1)).toEqual(['-3D', '6C'])

    const refused = clicks(t, col(2, 0), col(0, null))
    expect(statusText(refused)).toBe('Only a King can go into an empty column.')
  })

  it('ignores a click on an empty column with nothing selected', () => {
    const t = table({ cols: [[]] })
    expect(clickColumn(t, 0, null)).toBe(t)
  })

  it('marks the selected run, and only that run', () => {
    const t = clickColumn(table({ cols: [['-5C', '8H', '7C', '6D']] }), 0, 2)
    const at = (index: number) =>
      isSelected(t, { kind: 'tableau', column: 0, index })
    expect([0, 1, 2, 3].map(at)).toEqual([false, false, true, true])
    expect(isSelected(t, { kind: 'waste' })).toBe(false)
  })
})

describe('the foundations', () => {
  it('sends the selected waste card up when it is clicked again', () => {
    const t = table({ stock: ['5C'], waste: ['AH'], cols: [['QC']] })
    const selected = clickWaste(t)
    expect(isSelected(selected, { kind: 'waste' })).toBe(true)

    const after = clickWaste(selected)
    expect(codes(after.game.foundations[1])).toEqual(['AH'])
    expect(after.game.waste).toEqual([])
  })

  it('sends a column card up when it is clicked twice', () => {
    const t = table({
      found: { S: 1 },
      cols: [
        ['-6D', '3S'],
        ['-KC', '2S'],
      ],
    })
    const after = clicks(t, col(1, 1), col(1, 1), col(0, 1), col(0, 1))
    expect(codes(after.game.foundations[0])).toEqual(['AS', '2S', '3S'])
    expect(after.game.moves).toBe(2)
  })

  it('refuses the wrong card onto a foundation, with a reason', () => {
    const t = table({
      found: { S: 1 },
      cols: [
        ['-6D', '3S'],
        ['-KC', '2S'],
      ],
    })
    const after = clicks(t, col(0, 1), found(0))
    expect(statusText(after)).toBe('The ♠ foundation needs the 2♠ next.')
  })

  it('refuses a run onto a foundation', () => {
    const t = table({ found: { H: 7 }, cols: [['-5C', '8H', '7C']] })
    const after = clicks(t, col(0, 1), found(1))
    expect(statusText(after)).toBe(
      'Only one card at a time can go to a foundation.',
    )
  })

  it("brings a foundation's top card back down", () => {
    const t = table({ found: { H: 7 }, cols: [['-2D', '8C'], ['QS']] })
    const after = clicks(t, found(1), col(0, 1))
    expect(columnOf(after, 0)).toEqual(['-2D', '8C', '7H'])
    expect(after.game.foundations[1]).toHaveLength(6)
  })

  it('deselects a foundation clicked twice, rather than moving it', () => {
    const t = table({ found: { H: 7 } })
    const after = clicks(t, found(1), found(1))
    expect(after.selection).toBeNull()
    expect(after.game).toBe(t.game)
  })

  it('ignores an empty foundation with nothing selected', () => {
    const t = table({})
    expect(clickFoundation(t, 2)).toBe(t)
  })
})

describe('the stock', () => {
  it('clears any selection before drawing', () => {
    const t = table({ stock: ['KD', '3C', '9S'], cols: [['10H']] })
    const after = clicks(t, col(0, 0), clickStock)
    expect(after.selection).toBeNull()
    expect(codes(after.game.waste)).toEqual(['9S'])
    expect(after.game.moves).toBe(1)
  })

  it('counts drawing and turning the waste over as a move each', () => {
    const t = table({ waste: ['2C', '9D', 'JS'] })
    const after = clicks(t, clickStock, clickStock)
    expect(after.game.moves).toBe(2)
    expect(codes(after.game.waste)).toEqual(['2C'])
  })

  it('does nothing when the stock and waste are both empty', () => {
    const t = table({ cols: [['10H']] })
    expect(clickStock(t)).toBe(t)
  })

  it('selects only the top of the waste', () => {
    const t = clickStock(
      table({ draw: 3, stock: ['QS', '5H', 'QD', '7C', '4H'], cols: [['KC']] }),
    )
    const after = clicks(t, clickWaste, col(0, 0))
    expect(columnOf(after, 0)).toEqual(['KC', 'QD'])
    expect(codes(after.game.waste)).toEqual(['4H', '7C'])
  })
})

describe('undo', () => {
  const flip = table({ cols: [['-JH', '-2S', '4C'], ['5D'], ['-8C', 'KS']] })

  it('reverses the last move, turns the uncovered card back down, and the counter back', () => {
    const moved = clicks(flip, col(0, 2), col(1, 0))
    expect(columnOf(moved, 0)).toEqual(['-JH', '2S'])
    expect(moved.game.moves).toBe(1)

    const undone = undo(moved)
    expect(undone.game).toEqual(flip.game)
    expect(columnOf(undone, 0)).toEqual(['-JH', '-2S', '4C'])
    expect(undone.game.moves).toBe(0)
    expect(statusText(undone)).toBe('Undone.')
    expect(canUndo(undone)).toBe(false)
  })

  it('goes back to the deal and no further', () => {
    const start = table({ stock: ['KD', '3C', '9S'] })
    const drawn = clicks(start, clickStock, clickStock, clickStock)
    const back = clicks(drawn, undo, undo, undo)
    expect(back.game).toEqual(start.game)
    expect(undo(back)).toBe(back)
  })

  it('takes back a draw and a turn of the waste', () => {
    const t = table({ waste: ['2C', '9D', 'JS'] })
    const turned = clickStock(t)
    expect(undo(turned).game).toEqual(t.game)
  })

  it('is not available once the game is won', () => {
    const t = table({ stock: ['KC'], found: { S: 13, H: 13, D: 13, C: 12 } })
    const won = clicks(t, clickStock, clickWaste, clickWaste)
    expect(isWon(won.game)).toBe(true)
    expect(canUndo(won)).toBe(false)
    expect(undo(won)).toBe(won)
  })
})

describe('winning and auto-complete', () => {
  it('announces the win with the move count', () => {
    const t = table({ stock: ['KC'], found: { S: 13, H: 13, D: 13, C: 12 } })
    const won = clicks(t, clickStock, clickWaste, clickWaste)
    expect(statusText(won)).toBe('You won in 2 moves!')
  })

  it('ignores every click once won', () => {
    const t = table({ stock: ['KC'], found: { S: 13, H: 13, D: 13, C: 12 } })
    const won = clicks(t, clickStock, clickWaste, clickWaste)
    expect(clickStock(won)).toBe(won)
    expect(clickFoundation(won, 3)).toBe(won)
  })

  const nearlyDone = table({
    found: { S: 10, H: 10, D: 9, C: 11 },
    cols: [
      ['KH', 'QS', 'JD'],
      ['KS', 'QD'],
      ['KD', 'QC', 'JH'],
      ['KC', 'QH'],
      ['-JS', '10D'],
    ],
  })

  it('does not start while a card is face down', () => {
    expect(isBusy(nearlyDone)).toBe(false)
    expect(finishOne(nearlyDone)).toBe(nearlyDone)
  })

  it('finishes itself, one card at a time, once every card is face up', () => {
    let t = clicks(nearlyDone, col(4, 1), col(4, 1))
    expect(isBusy(t)).toBe(true)
    expect(statusText(t)).toMatch(/finishing the game/)
    // Clicks are ignored while it finishes.
    expect(clickColumn(t, 0, 2)).toBe(t)
    expect(canUndo(t)).toBe(false)

    let steps = 0
    while (!isWon(t.game)) {
      const next = finishOne(t)
      expect(next).not.toBe(t)
      t = next
      steps++
    }
    expect(steps).toBe(11)
    expect(statusText(t)).toBe(`You won in ${t.game.moves} moves!`)
  })
})

describe('statusText', () => {
  it('says what to do when nothing has happened', () => {
    const t = newTable(deal(1, () => 0.5))
    expect(statusText(t)).toBe('Select a card, then where it should go.')
  })
})
