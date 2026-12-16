import { describe, expect, it } from 'vitest'
import { REFERENCE, REFERENCE_SOLUTION } from './fixtures'
import { gridOf } from './grid'
import {
  cellsLeft,
  conflicts,
  enter,
  erase,
  gameOf,
  highlightOf,
  isEntry,
  isGiven,
  isSolved,
  newGame,
  statusText,
  type Game,
} from './game'

const NO_ENTRIES = '.'.repeat(36)

/**
 * The reference puzzle with `entries` laid over it, in the doc's shorthand.
 * Most of the doc's test cases are exactly this: the reference puzzle plus a
 * handful of entries.
 */
function reference(entries: string = NO_ENTRIES): Game {
  return gameOf(gridOf(REFERENCE), gridOf(entries))
}

/** The doc's "one cell left" position: only row 6, column 3 (index 32) empty. */
const ONE_LEFT = '..53144.3..5...5.153.64.3.21561.....'

/** Index of a 1-based row and column, to keep fixtures readable. */
function at(row: number, column: number): number {
  return (row - 1) * 6 + (column - 1)
}

describe('newGame', () => {
  it('starts with the givens on the board and nothing else', () => {
    const game = newGame(gridOf(REFERENCE))
    expect(game.cells).toEqual(game.givens)
    expect(cellsLeft(game)).toBe(20)
  })

  it('marks givens as givens and nothing as an entry', () => {
    const game = newGame(gridOf(REFERENCE))
    expect(isGiven(game, 0)).toBe(true)
    expect(isGiven(game, 2)).toBe(false)
    expect(game.cells.some((_, i) => isEntry(game, i))).toBe(false)
  })
})

describe('givens', () => {
  it('cannot be overwritten', () => {
    const game = reference()
    // Row 2, column 2 holds the given 1.
    expect(enter(game, at(2, 2), 2)).toBe(game)
  })

  it('cannot be erased', () => {
    const game = reference()
    expect(erase(game, at(2, 2))).toBe(game)
  })
})

describe('entering and erasing', () => {
  it('places a digit in an empty cell', () => {
    const next = enter(reference(), at(2, 6), 5)
    expect(next.cells[at(2, 6)]).toBe(5)
    expect(isEntry(next, at(2, 6))).toBe(true)
    expect(cellsLeft(next)).toBe(19)
  })

  it('replaces an existing entry', () => {
    const before = enter(reference(), at(2, 6), 5)
    const after = enter(before, at(2, 6), 4)
    expect(after.cells[at(2, 6)]).toBe(4)
    expect(cellsLeft(after)).toBe(19)
  })

  it('leaves the digit in place when the same one is entered again', () => {
    const game = enter(reference(), at(2, 6), 5)
    expect(enter(game, at(2, 6), 5)).toBe(game)
  })

  it('erases an entry', () => {
    const game = enter(reference(), at(2, 6), 5)
    const erased = erase(game, at(2, 6))
    expect(erased.cells[at(2, 6)]).toBeNull()
    expect(cellsLeft(erased)).toBe(20)
  })

  it('does nothing erasing an empty cell', () => {
    const game = reference()
    expect(erase(game, at(2, 6))).toBe(game)
  })

  it('ignores digits outside 1 to 6', () => {
    const game = reference()
    for (const digit of [0, 7, 9, -1, 1.5, Number.NaN]) {
      expect(enter(game, at(2, 6), digit)).toBe(game)
    }
  })

  it('ignores cells off the board', () => {
    const game = reference()
    expect(enter(game, -1, 3)).toBe(game)
    expect(enter(game, 36, 3)).toBe(game)
  })

  it('never mutates the game it was given', () => {
    const game = reference()
    const before = [...game.cells]
    enter(game, at(2, 6), 5)
    expect(game.cells).toEqual(before)
  })
})

describe('conflicts', () => {
  it('marks both cells when a digit repeats in a row', () => {
    // Row 1, columns 3 and 4.
    const game = reference('..33' + '.'.repeat(32))
    expect(conflicts(game)).toEqual(new Set([at(1, 3), at(1, 4)]))
  })

  it('marks both cells when a digit repeats in a column', () => {
    const game = reference('..3.......................3.........')
    expect(conflicts(game)).toEqual(new Set([at(1, 3), at(5, 3)]))
  })

  it('marks both cells when a digit repeats in a box', () => {
    // Row 1, column 3 and row 2, column 1: same box, different row and column.
    const game = reference('..3...3.............................')
    expect(conflicts(game)).toEqual(new Set([at(1, 3), at(2, 1)]))
  })

  it('marks the given an entry clashes with', () => {
    // A 1 at row 2, column 6 shares row 2 with the given 1 at column 2.
    const game = reference('...........1........................')
    expect(conflicts(game)).toEqual(new Set([at(2, 2), at(2, 6)]))
  })

  it('clears from both cells when one of the pair is removed', () => {
    const clashing = reference('..33' + '.'.repeat(32))
    expect(conflicts(erase(clashing, at(1, 3))).size).toBe(0)
  })

  it('does not mark a wrong digit that clashes with nothing', () => {
    // The answer at row 1, column 3 is 5; a 3 is wrong but sees no other 3.
    const game = reference('..3' + '.'.repeat(33))
    expect(REFERENCE_SOLUTION[at(1, 3)]).toBe('5')
    expect(conflicts(game).size).toBe(0)
  })

  it('finds nothing in the puzzle as dealt', () => {
    expect(conflicts(reference()).size).toBe(0)
  })
})

describe('solving', () => {
  it('is solved when the last cell is filled without a clash', () => {
    const almost = reference(ONE_LEFT)
    expect(isSolved(almost)).toBe(false)
    const done = enter(almost, at(6, 3), 6)
    expect(isSolved(done)).toBe(true)
  })

  it('is not solved while full but clashing, and is once the clash is fixed', () => {
    // Row 1, columns 3 and 4 the wrong way round.
    const swapped = '..35' + ONE_LEFT.slice(4)
    const full = enter(reference(swapped), at(6, 3), 6)
    expect(cellsLeft(full)).toBe(0)
    expect(isSolved(full)).toBe(false)

    const fixed = enter(enter(full, at(1, 3), 5), at(1, 4), 3)
    expect(isSolved(fixed)).toBe(true)
  })

  it('accepts no more input once solved', () => {
    const solved = enter(reference(ONE_LEFT), at(6, 3), 6)
    expect(enter(solved, at(1, 3), 4)).toBe(solved)
    expect(erase(solved, at(1, 3))).toBe(solved)
  })
})

describe('statusText', () => {
  it('counts the cells left after every entry and erase', () => {
    let game = reference('..53144.3..5...5.153.64.3.2156......')
    expect(statusText(game)).toBe('2 cells left')
    game = enter(game, at(6, 1), 1)
    expect(statusText(game)).toBe('1 cell left')
    game = erase(game, at(6, 1))
    expect(statusText(game)).toBe('2 cells left')
    game = enter(game, at(6, 1), 1)
    expect(statusText(game)).toBe('1 cell left')
    game = enter(game, at(6, 3), 6)
    expect(statusText(game)).toBe('Solved!')
  })

  it('mentions a clash only while one exists', () => {
    const clashing = reference('..33' + '.'.repeat(32))
    expect(statusText(clashing)).toBe('18 cells left — some numbers clash')
    expect(statusText(erase(clashing, at(1, 3)))).toBe('19 cells left')
  })

  it('says a full grid clashes rather than counting zero cells left', () => {
    const full = enter(reference('..35' + ONE_LEFT.slice(4)), at(6, 3), 6)
    expect(statusText(full)).toBe('The grid is full, but some numbers clash.')
  })
})

describe('highlightOf', () => {
  it('highlights nothing with no cell selected', () => {
    const game = reference()
    for (let i = 0; i < 36; i++) expect(highlightOf(game, null, i)).toBeNull()
  })

  it('tints the row, column and box and highlights the same digit', () => {
    // The given 1 at row 2, column 2; the only other 1 is at row 4, column 3.
    const game = reference()
    const selected = at(2, 2)
    expect(highlightOf(game, selected, selected)).toBe('selected')
    expect(highlightOf(game, selected, at(4, 3))).toBe('same')
    expect(highlightOf(game, selected, at(2, 6))).toBe('peer') // row
    expect(highlightOf(game, selected, at(6, 2))).toBe('peer') // column
    expect(highlightOf(game, selected, at(1, 3))).toBe('peer') // box
    expect(highlightOf(game, selected, at(6, 6))).toBeNull()
  })

  it('highlights no digits when the selected cell is empty', () => {
    const game = reference()
    const selected = at(2, 6)
    const same = game.cells.filter(
      (_, i) => highlightOf(game, selected, i) === 'same',
    )
    expect(same).toHaveLength(0)
    expect(highlightOf(game, selected, at(2, 1))).toBe('peer')
  })
})
