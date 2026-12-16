import { describe, expect, it } from 'vitest'
import { referenceCages, referenceSolution } from './fixtures'
import {
  badCages,
  cageFails,
  cageOfCell,
  cellsLeft,
  clashes,
  describeCell,
  digitForKey,
  directionForKey,
  enter,
  erase,
  gameOf,
  highlight,
  isCageHead,
  isSolved,
  move,
  newGame,
  outline,
  statusText,
  valueAt,
  type Game,
} from './game'
import { CELLS, type Digit } from './grid'

/**
 * The rules about entries, clashes, cage totals and solving, all on the
 * design doc's reference puzzle. Row and column count from 1, the way the doc
 * and the screen name cells.
 */

const CAGES = referenceCages()
const SOLUTION = referenceSolution()

function at(row: number, column: number): number {
  return (row - 1) * 9 + (column - 1)
}

function reference(): Game {
  return gameOf(CAGES)
}

/** Places digits by `[row, column, digit]`. */
function play(game: Game, ...moves: [number, number, Digit][]): Game {
  return moves.reduce((g, [r, c, d]) => enter(g, at(r, c), d), game)
}

/** The reference puzzle with every cell filled from the solution except `except`. */
function allBut(...except: number[]): Game {
  let game = reference()
  for (let i = 0; i < CELLS; i++) {
    if (!except.includes(i)) game = enter(game, i, SOLUTION[i] as Digit)
  }
  return game
}

/** The cage index holding `cell`. */
function cageAt(game: Game, cell: number): number {
  return game.cageOf[cell]
}

describe('a new puzzle', () => {
  it('starts with every cell empty; the cage totals are the only clues', () => {
    const game = newGame({
      cages: CAGES,
      solution: SOLUTION,
      difficulty: 'hard',
    })
    expect(game.entries.every((v) => v === null)).toBe(true)
    expect(cellsLeft(game)).toBe(81)
    expect(game.difficulty).toBe('hard')
    expect(statusText(game)).toBe('81 cells left')
  })

  it('puts every cell in exactly one cage', () => {
    const game = reference()
    expect(game.cageOf.every((k) => k >= 0)).toBe(true)
    for (let i = 0; i < CELLS; i++) {
      expect(cageOfCell(game, i).cells).toContain(i)
    }
  })

  it('shows each total once, in the leftmost cell of the cage’s top row', () => {
    const game = reference()
    const heads = Array.from({ length: CELLS }, (_, i) => i).filter((i) =>
      isCageHead(game, i),
    )
    expect(heads).toHaveLength(CAGES.length)
    // The cage n runs down column 7 and turns right at row 3: its head is
    // row 1, column 7. The cage d is three cells of row 9 under row 8,
    // column 3: its head is the top one, not the leftmost overall.
    expect(isCageHead(game, at(1, 7))).toBe(true)
    expect(isCageHead(game, at(8, 3))).toBe(true)
    expect(isCageHead(game, at(9, 1))).toBe(false)
  })

  it('draws a cage’s outline only where it meets another cage', () => {
    const game = reference()
    // Row 1, columns 1-2 are separate two-cell cages running downwards.
    expect(outline(game, at(1, 1))).toEqual({
      top: true,
      bottom: false,
      left: true,
      right: true,
    })
    // The cage p crosses the box line between rows 6 and 7.
    expect(outline(game, at(6, 3)).bottom).toBe(false)
    expect(outline(game, at(7, 3)).top).toBe(false)
  })
})

describe('entering and erasing', () => {
  it('places a digit in an empty cell', () => {
    const game = play(reference(), [1, 1, 8])
    expect(valueAt(game, at(1, 1))).toBe(8)
    expect(cellsLeft(game)).toBe(80)
  })

  it('replaces a digit already in the cell', () => {
    const game = play(reference(), [1, 1, 8], [1, 1, 3])
    expect(valueAt(game, at(1, 1))).toBe(3)
    expect(cellsLeft(game)).toBe(80)
  })

  it('returns the same game for a digit already there', () => {
    const game = play(reference(), [1, 1, 8])
    expect(enter(game, at(1, 1), 8)).toBe(game)
  })

  it('empties a cell, and leaves an empty one alone', () => {
    const game = play(reference(), [1, 1, 8])
    expect(valueAt(erase(game, at(1, 1)), at(1, 1))).toBeNull()
    const empty = reference()
    expect(erase(empty, at(1, 1))).toBe(empty)
  })

  it('never mutates the game it was given', () => {
    const game = reference()
    enter(game, at(1, 1), 8)
    expect(valueAt(game, at(1, 1))).toBeNull()
  })

  it('reads only the digits 1 to 9 from the keyboard', () => {
    expect(digitForKey('1')).toBe(1)
    expect(digitForKey('9')).toBe(9)
    for (const key of ['0', 'a', 'Enter', ' ', '10', 'Backspace']) {
      expect(digitForKey(key)).toBeNull()
    }
  })
})

describe('clashes', () => {
  it('marks both cells of the same digit twice in a row', () => {
    const game = play(reference(), [1, 1, 5], [1, 9, 5])
    expect([...clashes(game)].sort()).toEqual([at(1, 1), at(1, 9)].sort())
  })

  it('marks both cells of the same digit twice in a column', () => {
    const game = play(reference(), [1, 1, 5], [9, 1, 5])
    expect(clashes(game)).toEqual(new Set([at(1, 1), at(9, 1)]))
  })

  it('marks both cells of the same digit twice in a box', () => {
    const game = play(reference(), [1, 1, 5], [3, 3, 5])
    expect(clashes(game)).toEqual(new Set([at(1, 1), at(3, 3)]))
  })

  it('marks the same digit twice in one cage, even sharing no row, column or box', () => {
    // The cage v holds row 5, column 5 and row 6, column 7: different rows,
    // columns and boxes.
    const game = reference()
    expect(cageAt(game, at(5, 5))).toBe(cageAt(game, at(6, 7)))
    const played = play(game, [5, 5, 4], [6, 7, 4])
    expect(clashes(played)).toEqual(new Set([at(5, 5), at(6, 7)]))
  })

  it('clears from both cells once one is removed', () => {
    const game = play(reference(), [1, 1, 5], [1, 9, 5])
    expect(clashes(erase(game, at(1, 9))).size).toBe(0)
  })

  it('never marks a wrong digit that breaks no rule', () => {
    // Row 1, column 1 is 8 in the answer; 3 breaks nothing on an empty board.
    const game = play(reference(), [1, 1, 3])
    expect(clashes(game).size).toBe(0)
    expect(badCages(game).size).toBe(0)
  })

  it('allows a clashing digit -- it is pointed out, not refused', () => {
    const game = play(reference(), [1, 1, 5], [1, 9, 5])
    expect(valueAt(game, at(1, 9))).toBe(5)
  })
})

describe('cage totals', () => {
  // The cage h: row 1, columns 3-4 and row 2, column 3, totalling 20.
  const h = () => cageOfCell(reference(), at(1, 3))

  it('does not mark a cage that is not full and not over its total', () => {
    expect(h().total).toBe(20)
    const game = play(reference(), [1, 3, 9], [1, 4, 9])
    // 18 of 20 with a cell to go: short is never marked, even though only
    // a 2 could finish it (and 2 would clash with nothing).
    expect(cageFails(game, h())).toBe(false)
    // A clash in the cage is a clash, not a cage that fails to add up.
    expect(clashes(game).size).toBe(2)
  })

  it('marks a cage as soon as it is over its total, even before it is full', () => {
    // The two-cell cage s (row 1, columns 5-6) totals 6: one 7 is over,
    // with the other cell still empty.
    const s = cageOfCell(reference(), at(1, 5))
    expect(s.total).toBe(6)
    expect(cageFails(play(reference(), [1, 5, 7]), s)).toBe(true)
    expect(cageFails(play(reference(), [1, 5, 5]), s)).toBe(false)
    // Full and over counts too.
    const full = play(reference(), [1, 3, 9], [1, 4, 8], [2, 3, 7])
    expect(cageFails(full, h())).toBe(true)
  })

  it('marks a full cage that is short, and clears once it adds up', () => {
    let game = play(reference(), [1, 3, 6], [1, 4, 9], [2, 3, 4])
    expect(cageFails(game, h())).toBe(true)
    expect(badCages(game)).toEqual(new Set([cageAt(game, at(1, 3))]))
    game = enter(game, at(2, 3), 5)
    expect(cageFails(game, h())).toBe(false)
  })

  it('does not mark a full cage that adds up with the wrong digits', () => {
    // The answer is 6, 9, 5; 8, 7, 5 also make 20.
    const game = play(reference(), [1, 3, 8], [1, 4, 7], [2, 3, 5])
    expect(cageFails(game, h())).toBe(false)
    expect(badCages(game).size).toBe(0)
  })

  it('marks a single-cell cage holding anything but its total', () => {
    const single = { cells: [0], total: 4 }
    const others = Array.from({ length: CELLS - 1 }, (_, i) => ({
      cells: [i + 1],
      total: 1,
    }))
    const game = gameOf([single, ...others])
    expect(cageFails(enter(game, 0, 4), single)).toBe(false)
    expect(cageFails(enter(game, 0, 3), single)).toBe(true)
  })
})

describe('solving', () => {
  it('is solved by filling the last cell so nothing clashes and every cage adds up', () => {
    const last = at(5, 5)
    const game = allBut(last)
    expect(isSolved(game)).toBe(false)
    expect(statusText(game)).toBe('1 cell left')
    const done = enter(game, last, SOLUTION[last] as Digit)
    expect(isSolved(done)).toBe(true)
    expect(statusText(done)).toBe('Solved!')
  })

  it('is not solved while a full grid clashes, and is once the clash is fixed', () => {
    const last = at(1, 1)
    const wrong = enter(allBut(last), last, 7) // 7 is already in row 1
    expect(cellsLeft(wrong)).toBe(0)
    expect(isSolved(wrong)).toBe(false)
    expect(statusText(wrong)).toMatch(
      /^The grid is full, but some numbers clash/,
    )
    expect(isSolved(enter(wrong, last, 8))).toBe(true)
  })

  it('is not solved while a full grid with no clashes has a cage that does not add up', () => {
    // A full grid with no clashes that is not the solution: swap two digits
    // across a pair of cells that keeps every row, column and box intact
    // -- relabel 1 and 2 everywhere, which keeps the Sudoku rules but
    // breaks every cage holding exactly one of them.
    let game = reference()
    for (let i = 0; i < CELLS; i++) {
      const v = SOLUTION[i] as Digit
      game = enter(game, i, v === 1 ? 2 : v === 2 ? 1 : v)
    }
    expect(cellsLeft(game)).toBe(0)
    expect(clashes(game).size).toBe(0)
    expect(badCages(game).size).toBeGreaterThan(1)
    expect(isSolved(game)).toBe(false)
    expect(statusText(game)).toBe(
      'The grid is full, but some cages do not add up.',
    )
  })

  it('accepts no more input once solved', () => {
    const game = allBut()
    expect(isSolved(game)).toBe(true)
    expect(enter(game, 0, 1)).toBe(game)
    expect(erase(game, 0)).toBe(game)
  })
})

describe('status line', () => {
  it('counts cells left after every entry and erase, with the right plural', () => {
    let game = reference()
    expect(statusText(game)).toBe('81 cells left')
    game = play(game, [1, 1, 8])
    expect(statusText(game)).toBe('80 cells left')
    game = erase(game, at(1, 1))
    expect(statusText(game)).toBe('81 cells left')
    expect(statusText(allBut(at(1, 1)))).toBe('1 cell left')
    expect(statusText(allBut(at(1, 1), at(1, 2)))).toBe('2 cells left')
  })

  it('mentions a clash while one exists, and stops once it is fixed', () => {
    const game = play(reference(), [1, 1, 5], [1, 9, 5])
    expect(statusText(game)).toBe('79 cells left — some numbers clash')
    expect(statusText(erase(game, at(1, 9)))).toBe('80 cells left')
  })

  it('mentions a cage that does not add up, and stops once it is fixed', () => {
    const game = play(reference(), [1, 5, 7]) // the cage s totals 6
    expect(statusText(game)).toBe('80 cells left — a cage does not add up')
    const two = play(game, [1, 1, 9], [2, 1, 8]) // the cage o totals 11
    expect(statusText(two)).toBe('78 cells left — some cages do not add up')
    expect(statusText(enter(game, at(1, 5), 2))).toBe('80 cells left')
  })

  it('mentions both at once', () => {
    // 7 at row 1, column 5 is over the cage s; 7 at row 5, column 5
    // clashes with it down the column but fits its own cage.
    const game = play(reference(), [1, 5, 7], [5, 5, 7])
    expect(statusText(game)).toBe(
      '79 cells left — some numbers clash and a cage does not add up',
    )
  })
})

describe('highlighting', () => {
  it('lights nothing with no selection', () => {
    const game = reference()
    for (let i = 0; i < CELLS; i++) expect(highlight(game, null, i)).toBeNull()
  })

  it('tints row, column and box, tints the cage more, and lights the same digit', () => {
    // The cage v: (5,5), (5,6), (6,6), (6,7). Select (5,5) holding 6.
    const game = play(reference(), [5, 5, 6], [1, 6, 6], [6, 7, 2])
    const sel = at(5, 5)
    expect(highlight(game, sel, sel)).toBe('selected')
    expect(highlight(game, sel, at(1, 6))).toBe('same')
    expect(highlight(game, sel, at(6, 7))).toBe('cage') // shares nothing else
    expect(highlight(game, sel, at(5, 6))).toBe('cage') // also in row 5
    expect(highlight(game, sel, at(5, 1))).toBe('peer')
    expect(highlight(game, sel, at(9, 5))).toBe('peer')
    expect(highlight(game, sel, at(4, 4))).toBe('peer')
    expect(highlight(game, sel, at(1, 1))).toBeNull()

    const kinds = Array.from({ length: CELLS }, (_, i) =>
      highlight(game, sel, i),
    )
    expect(kinds.filter((k) => k === 'cage')).toHaveLength(3)
    expect(kinds.filter((k) => k === 'same')).toHaveLength(1)
  })

  it('lights no digits from an empty cell', () => {
    const game = play(reference(), [1, 6, 6])
    const kinds = Array.from({ length: CELLS }, (_, i) =>
      highlight(game, at(5, 5), i),
    )
    expect(kinds.filter((k) => k === 'same')).toHaveLength(0)
    expect(kinds.filter((k) => k === 'cage')).toHaveLength(3)
  })
})

describe('moving the selection', () => {
  it('moves one cell at a time and stops at the edges', () => {
    expect(move(0, 'up')).toBe(0)
    expect(move(0, 'left')).toBe(0)
    expect(move(0, 'right')).toBe(1)
    expect(move(0, 'down')).toBe(9)
    expect(move(80, 'down')).toBe(80)
    expect(move(80, 'right')).toBe(80)
    expect(move(8, 'right')).toBe(8)
  })

  it('reads the four arrow keys and nothing else', () => {
    expect(directionForKey('ArrowUp')).toBe('up')
    expect(directionForKey('ArrowDown')).toBe('down')
    expect(directionForKey('ArrowLeft')).toBe('left')
    expect(directionForKey('ArrowRight')).toBe('right')
    expect(directionForKey('w')).toBeNull()
  })
})

describe('describeCell', () => {
  it('names the row, column, digit or empty, and the cage’s size and total', () => {
    const game = reference()
    expect(describeCell(game, at(1, 1))).toBe(
      'row 1, column 1, empty, cage of 2 cells totalling 11',
    )
    expect(describeCell(play(game, [1, 3, 6]), at(1, 3))).toBe(
      'row 1, column 3, 6, cage of 3 cells totalling 20',
    )
  })

  it('announces a clash and a cage that does not add up', () => {
    const game = play(reference(), [1, 5, 7], [5, 5, 7])
    expect(describeCell(game, at(1, 5))).toBe(
      'row 1, column 5, 7, conflicts, cage of 2 cells totalling 6, cage does not add up',
    )
    expect(describeCell(game, at(1, 6))).toBe(
      'row 1, column 6, empty, cage of 2 cells totalling 6, cage does not add up',
    )
  })

  it('says “cell”, not “cells”, for a single-cell cage', () => {
    const cages = Array.from({ length: CELLS }, (_, i) => ({
      cells: [i],
      total: 1,
    }))
    expect(describeCell(gameOf(cages), 0)).toBe(
      'row 1, column 1, empty, cage of 1 cell totalling 1',
    )
  })
})
