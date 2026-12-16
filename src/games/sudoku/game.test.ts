import { describe, expect, it } from 'vitest'
import {
  cellsLeft,
  clashes,
  describeCell,
  digitForKey,
  directionForKey,
  enter,
  erase,
  gameOf,
  highlight,
  isSolved,
  move,
  newGame,
  statusText,
  values,
  type Game,
} from './game'
import { parseGrid, PEERS, solve, type Digit, type Grid } from './puzzle'

/** The reference puzzle from docs/sudoku.html -- 32 givens, 49 cells left. */
const REFERENCE =
  '6....9.1885..26...49..........8.39643....25...76....3.5.....4...839......245.739.'
const GIVENS = parseGrid(REFERENCE)
const SOLUTION = solve(GIVENS) as Grid

/** Row and column, both from 1 -- the way the doc and the screen name cells. */
function at(row: number, column: number): number {
  return (row - 1) * 9 + (column - 1)
}

function reference(): Game {
  return gameOf(GIVENS)
}

/** The reference puzzle with every empty cell filled from the solution except `except`. */
function allBut(...except: number[]): Game {
  let game = reference()
  GIVENS.forEach((v, i) => {
    if (v === null && !except.includes(i)) {
      game = enter(game, i, SOLUTION[i] as Digit)
    }
  })
  return game
}

/** An empty cell of the reference puzzle: row 1 reads 6....9.18. */
const EMPTY = at(1, 2)
const GIVEN = at(2, 1) // the 8 at row 2, column 1

describe('newGame', () => {
  it('starts with the givens and no entries', () => {
    const game = newGame({
      givens: GIVENS,
      solution: SOLUTION,
      difficulty: 'hard',
    })
    expect(values(game)).toEqual(GIVENS)
    expect(game.entries.every((v) => v === null)).toBe(true)
    expect(game.difficulty).toBe('hard')
    expect(cellsLeft(game)).toBe(49)
  })
})

describe('givens', () => {
  it('cannot be overwritten', () => {
    const game = reference()
    expect(enter(game, GIVEN, 9)).toBe(game)
    expect(values(game)[GIVEN]).toBe(8)
  })

  it('cannot be erased', () => {
    const game = reference()
    expect(erase(game, GIVEN)).toBe(game)
  })

  it('drops an entry that a fixture tries to put on a given', () => {
    const entries = Array<Digit | null>(81).fill(null)
    entries[GIVEN] = 3
    expect(gameOf(GIVENS, entries).entries[GIVEN]).toBeNull()
  })
})

describe('entering and erasing', () => {
  it('places a digit in an empty cell', () => {
    const game = enter(reference(), EMPTY, 3)
    expect(values(game)[EMPTY]).toBe(3)
    expect(cellsLeft(game)).toBe(48)
  })

  it('replaces an entry already in the cell', () => {
    const game = enter(enter(reference(), EMPTY, 7), EMPTY, 3)
    expect(values(game)[EMPTY]).toBe(3)
    expect(cellsLeft(game)).toBe(48)
  })

  it('leaves the digit in place when the same one is entered again', () => {
    const once = enter(reference(), EMPTY, 3)
    expect(enter(once, EMPTY, 3)).toBe(once)
  })

  it('empties a cell holding an entry', () => {
    const game = erase(enter(reference(), EMPTY, 3), EMPTY)
    expect(values(game)[EMPTY]).toBeNull()
    expect(cellsLeft(game)).toBe(49)
  })

  it('treats erasing an empty cell as a no-op', () => {
    const game = reference()
    expect(erase(game, EMPTY)).toBe(game)
  })

  it('never changes the input game', () => {
    const game = reference()
    enter(game, EMPTY, 3)
    expect(game.entries[EMPTY]).toBeNull()
  })
})

describe('keys', () => {
  it('maps only the digits 1 to 9', () => {
    expect(digitForKey('1')).toBe(1)
    expect(digitForKey('9')).toBe(9)
    for (const key of ['0', 'a', 'Enter', ' ', '10', 'F1', 'Tab']) {
      expect(digitForKey(key)).toBeNull()
    }
  })

  it('maps the four arrow keys and nothing else', () => {
    expect(directionForKey('ArrowUp')).toBe('up')
    expect(directionForKey('ArrowDown')).toBe('down')
    expect(directionForKey('ArrowLeft')).toBe('left')
    expect(directionForKey('ArrowRight')).toBe('right')
    expect(directionForKey('w')).toBeNull()
  })
})

describe('move', () => {
  it('steps one cell at a time', () => {
    expect(move(at(5, 5), 'up')).toBe(at(4, 5))
    expect(move(at(5, 5), 'down')).toBe(at(6, 5))
    expect(move(at(5, 5), 'left')).toBe(at(5, 4))
    expect(move(at(5, 5), 'right')).toBe(at(5, 6))
  })

  it('stops at the edges rather than wrapping', () => {
    expect(move(at(1, 1), 'up')).toBe(at(1, 1))
    expect(move(at(1, 1), 'left')).toBe(at(1, 1))
    expect(move(at(9, 9), 'down')).toBe(at(9, 9))
    expect(move(at(9, 9), 'right')).toBe(at(9, 9))
    // The end of a row does not run on into the next one.
    expect(move(at(3, 9), 'right')).toBe(at(3, 9))
  })
})

describe('clashes', () => {
  // An empty board, so each test controls exactly what is on it.
  const blank = () => gameOf(parseGrid('.'.repeat(81)))

  it('marks both cells when a digit repeats in a row', () => {
    const game = enter(enter(blank(), at(1, 1), 5), at(1, 9), 5)
    expect([...clashes(game)].sort()).toEqual([at(1, 1), at(1, 9)].sort())
  })

  it('marks both cells when a digit repeats in a column', () => {
    const game = enter(enter(blank(), at(1, 4), 5), at(9, 4), 5)
    expect([...clashes(game)].sort()).toEqual([at(1, 4), at(9, 4)].sort())
  })

  it('marks both cells when a digit repeats in a box', () => {
    const game = enter(enter(blank(), at(4, 4), 5), at(6, 6), 5)
    expect([...clashes(game)].sort()).toEqual([at(4, 4), at(6, 6)].sort())
  })

  it('marks the given an entry collides with', () => {
    // Row 1 already holds a given 6 at column 1.
    const game = enter(reference(), EMPTY, 6)
    expect(clashes(game).has(EMPTY)).toBe(true)
    expect(clashes(game).has(at(1, 1))).toBe(true)
  })

  it('clears the mark from both cells when one is removed', () => {
    const clashing = enter(enter(blank(), at(1, 1), 5), at(1, 9), 5)
    expect(clashes(erase(clashing, at(1, 9))).size).toBe(0)
    expect(clashes(enter(clashing, at(1, 9), 4)).size).toBe(0)
  })

  it('does not mark a wrong digit that clashes with nothing', () => {
    // Find an empty cell with a digit that is wrong for it but appears
    // nowhere in its row, column or box. Entries are never checked against
    // the answer, so it must go unmarked.
    const game = reference()
    const grid = values(game)
    let found: { cell: number; digit: Digit } | null = null
    for (let cell = 0; cell < 81 && !found; cell++) {
      if (grid[cell] !== null) continue
      for (const digit of [1, 2, 3, 4, 5, 6, 7, 8, 9] as Digit[]) {
        if (digit === SOLUTION[cell]) continue
        if (PEERS[cell].every((j) => grid[j] !== digit)) {
          found = { cell, digit }
          break
        }
      }
    }
    expect(found).not.toBeNull()
    const { cell, digit } = found!
    expect(clashes(enter(game, cell, digit)).size).toBe(0)
  })

  it('still allows a clashing digit to be placed', () => {
    const game = enter(reference(), EMPTY, 6)
    expect(values(game)[EMPTY]).toBe(6)
  })

  it('has none on a fresh puzzle', () => {
    expect(clashes(reference()).size).toBe(0)
  })
})

describe('solving', () => {
  const last = EMPTY

  it('is solved when the last cell is filled with nothing clashing', () => {
    const almost = allBut(last)
    expect(isSolved(almost)).toBe(false)
    const done = enter(almost, last, SOLUTION[last] as Digit)
    expect(isSolved(done)).toBe(true)
  })

  it('is not solved while a full grid clashes, and is once fixed', () => {
    const almost = allBut(last)
    const wrong = enter(almost, last, 6) // clashes with row 1's given 6
    expect(cellsLeft(wrong)).toBe(0)
    expect(isSolved(wrong)).toBe(false)

    const fixed = enter(wrong, last, SOLUTION[last] as Digit)
    expect(isSolved(fixed)).toBe(true)
  })

  it('accepts no more input once solved', () => {
    const done = enter(allBut(last), last, SOLUTION[last] as Digit)
    const another = at(1, 3)
    expect(enter(done, another, 1)).toBe(done)
    expect(erase(done, another)).toBe(done)
  })
})

describe('statusText', () => {
  it('counts the cells left', () => {
    expect(statusText(reference())).toBe('49 cells left')
    expect(statusText(enter(reference(), EMPTY, 3))).toBe('48 cells left')
  })

  it('says "1 cell left", not "1 cells left"', () => {
    expect(statusText(allBut(EMPTY))).toBe('1 cell left')
  })

  it('mentions a clash while one exists, and stops once it is fixed', () => {
    const clashing = enter(reference(), EMPTY, 6)
    expect(statusText(clashing)).toBe('48 cells left — some numbers clash')
    expect(statusText(erase(clashing, EMPTY))).toBe('49 cells left')
  })

  it('says a full grid clashes rather than counting zero', () => {
    const wrong = enter(allBut(EMPTY), EMPTY, 6)
    expect(statusText(wrong)).toBe('The grid is full, but some numbers clash.')
  })

  it('announces the solve', () => {
    const done = enter(allBut(EMPTY), EMPTY, SOLUTION[EMPTY] as Digit)
    expect(statusText(done)).toBe('Solved!')
  })
})

describe('highlight', () => {
  it('lights nothing with no selection', () => {
    const game = reference()
    for (let i = 0; i < 81; i++) expect(highlight(game, null, i)).toBeNull()
  })

  it('tints the row, column and box, and lights every matching digit', () => {
    const game = reference()
    const selected = at(1, 1) // a given 6
    expect(highlight(game, selected, selected)).toBe('selected')
    expect(highlight(game, selected, at(1, 9))).toBe('peer')
    expect(highlight(game, selected, at(9, 1))).toBe('peer')
    expect(highlight(game, selected, at(3, 3))).toBe('peer')
    expect(highlight(game, selected, at(5, 5))).toBeNull()

    // Every other 6 on the board, wherever it is.
    const grid = values(game)
    const sixes = grid
      .map((v, i) => (v === 6 && i !== selected ? i : -1))
      .filter((i) => i >= 0)
    expect(sixes.length).toBeGreaterThan(0)
    for (const i of sixes) expect(highlight(game, selected, i)).toBe('same')
  })

  it('tints around an empty selection but lights no digits', () => {
    const game = reference()
    const lit = Array.from({ length: 81 }, (_, i) => highlight(game, EMPTY, i))
    expect(lit.includes('same')).toBe(false)
    expect(lit.filter((h) => h === 'peer')).toHaveLength(20)
  })

  it('lights entries as well as givens that match', () => {
    const game = enter(reference(), EMPTY, 3)
    const other3 = values(game).findIndex((v, i) => v === 3 && i !== EMPTY)
    expect(highlight(game, EMPTY, other3)).toBe('same')
  })
})

describe('describeCell', () => {
  it('names the row and column and says what the cell holds', () => {
    const game = enter(reference(), EMPTY, 3)
    expect(describeCell(game, GIVEN)).toBe('row 2, column 1, given 8')
    expect(describeCell(game, EMPTY)).toBe('row 1, column 2, 3')
    expect(describeCell(game, at(1, 3))).toBe('row 1, column 3, empty')
  })

  it('announces a clash', () => {
    const game = enter(reference(), EMPTY, 6)
    expect(describeCell(game, EMPTY)).toBe('row 1, column 2, 6, conflicts')
    expect(describeCell(game, at(1, 1))).toBe(
      'row 1, column 1, given 6, conflicts',
    )
  })
})
