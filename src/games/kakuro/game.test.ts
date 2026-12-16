import { describe, expect, it } from 'vitest'
import { DOC_PUZZLES, REFERENCE } from './fixtures'
import {
  cluesAt,
  describeClue,
  describeSquare,
  digitForKey,
  directionForKey,
  enter,
  erase,
  highlight,
  isSolved,
  move,
  newGame,
  repeats,
  runState,
  runsThrough,
  squaresLeft,
  statusText,
  type Game,
} from './game'
import { parsePuzzle, type Digit } from './puzzle'

/**
 * The reference puzzle from docs/kakuro.html. Rows and columns count from 1,
 * from the top-left square of the whole board, dark squares included:
 *
 *   ......
 *   ....62     across 8, clued at row 2, column 4 (which also clues down 18)
 *   ..1279     across 19
 *   ..798.     across 24
 *   .8479.     across 28
 *   .93...     across 12
 */
const PUZZLE = parsePuzzle(REFERENCE)
const SIZE = PUZZLE.board.size

function at(row: number, column: number, size = SIZE): number {
  return (row - 1) * size + (column - 1)
}

function fresh(): Game {
  return newGame(PUZZLE)
}

/** Enters each `[row, column, digit]` in turn. */
function play(game: Game, ...moves: [number, number, Digit][]): Game {
  return moves.reduce((g, [r, c, d]) => enter(g, at(r, c), d), game)
}

/** The reference puzzle with every square filled from the solution except `except`. */
function allBut(...except: number[]): Game {
  let game = fresh()
  PUZZLE.solution.forEach((v, i) => {
    if (v !== null && !except.includes(i)) game = enter(game, i, v)
  })
  return game
}

function runOf(
  game: Game,
  row: number,
  column: number,
  which: 'across' | 'down',
) {
  return runsThrough(game, at(row, column))![which]
}

describe('newGame', () => {
  it('starts with every white square empty -- there are no givens', () => {
    const game = fresh()
    expect(game.entries.every((v) => v === null)).toBe(true)
    expect(squaresLeft(game)).toBe(15)
  })

  it('keeps the solution out of the game', () => {
    expect(Object.keys(fresh())).not.toContain('solution')
  })
})

describe('entering and erasing', () => {
  it('places a digit in an empty white square', () => {
    const game = enter(fresh(), at(2, 5), 6)
    expect(game.entries[at(2, 5)]).toBe(6)
    expect(squaresLeft(game)).toBe(14)
  })

  it('replaces a digit already there', () => {
    const game = play(fresh(), [2, 5, 6], [2, 5, 3])
    expect(game.entries[at(2, 5)]).toBe(3)
    expect(squaresLeft(game)).toBe(14)
  })

  it('returns the same game for the digit already there', () => {
    const game = enter(fresh(), at(2, 5), 6)
    expect(enter(game, at(2, 5), 6)).toBe(game)
  })

  it('empties a square on erase', () => {
    const game = erase(enter(fresh(), at(2, 5), 6), at(2, 5))
    expect(game.entries[at(2, 5)]).toBeNull()
    expect(squaresLeft(game)).toBe(15)
  })

  it('cannot type into or erase a clue square or a blank dark square', () => {
    const game = fresh()
    expect(enter(game, at(2, 4), 5)).toBe(game) // a clue
    expect(enter(game, at(1, 1), 5)).toBe(game) // blank
    expect(erase(game, at(2, 4))).toBe(game)
  })

  it('accepts only the keys 1 to 9 as digits', () => {
    expect(digitForKey('1')).toBe(1)
    expect(digitForKey('9')).toBe(9)
    for (const key of ['0', 'a', ' ', 'Enter', '10', '-']) {
      expect(digitForKey(key)).toBeNull()
    }
  })
})

describe('repeats', () => {
  it('marks both squares of a digit twice in an across run', () => {
    const game = play(fresh(), [3, 3, 5], [3, 6, 5])
    expect([...repeats(game)].sort((a, b) => a - b)).toEqual([
      at(3, 3),
      at(3, 6),
    ])
  })

  it('marks both squares of a digit twice in a down run', () => {
    const game = play(fresh(), [3, 3, 4], [6, 3, 4])
    expect([...repeats(game)].sort((a, b) => a - b)).toEqual([
      at(3, 3),
      at(6, 3),
    ])
  })

  it('does not count the same digit in two runs of one row', () => {
    // Row 4 of the doc's first Medium puzzle is .459.479: two across runs,
    // split by a dark square, which share their 4 and their 9.
    const medium = parsePuzzle(DOC_PUZZLES.medium[0], 'medium')
    const size = medium.board.size
    let game = newGame(medium)
    game = enter(game, at(4, 2, size), 4)
    game = enter(game, at(4, 6, size), 4)
    expect(repeats(game).size).toBe(0)
  })

  it('clears the mark from both squares once the repeat is gone', () => {
    let game = play(fresh(), [3, 3, 5], [3, 6, 5])
    game = erase(game, at(3, 6))
    expect(repeats(game).size).toBe(0)
  })
})

describe('totals', () => {
  it('marks a full run that does not add up', () => {
    const game = play(fresh(), [2, 5, 1], [2, 6, 2])
    expect(runState(game, runOf(game, 2, 5, 'across'))).toBe('wrong')
  })

  it('marks a run already over its total before it is full', () => {
    // Across 19 holds four squares; 9 + 8 + 7 is already 24.
    const game = play(fresh(), [3, 3, 9], [3, 4, 8], [3, 5, 7])
    expect(runState(game, runOf(game, 3, 3, 'across'))).toBe('wrong')
  })

  it('never marks a run that is short and under its total', () => {
    // 1 + 1 can never reach 19 with two squares left of nine at most each,
    // but working that out is the puzzle.
    const game = play(fresh(), [3, 3, 1], [3, 4, 1])
    expect(runState(game, runOf(game, 3, 3, 'across'))).toBe('open')
  })

  it('ticks a full run that adds up with no repeat', () => {
    const game = play(fresh(), [2, 5, 6], [2, 6, 2])
    expect(runState(game, runOf(game, 2, 5, 'across'))).toBe('done')
  })

  it('does not tick a full run that adds up only by repeating a digit', () => {
    // Across 8 with 4 and 4.
    const game = play(fresh(), [2, 5, 4], [2, 6, 4])
    expect(runState(game, runOf(game, 2, 5, 'across'))).toBe('open')
    expect(repeats(game).size).toBe(2)
  })

  it('clears the mark once the total is corrected', () => {
    let game = play(fresh(), [2, 5, 1], [2, 6, 2])
    game = enter(game, at(2, 5), 6)
    expect(runState(game, runOf(game, 2, 5, 'across'))).toBe('done')
  })

  it('never checks entries against the answer', () => {
    // 5 and 3 make 8 just as 6 and 2 do: wrong digits, but nothing to see.
    const game = play(fresh(), [2, 5, 5], [2, 6, 3])
    expect(repeats(game).size).toBe(0)
    expect(runState(game, runOf(game, 2, 5, 'across'))).toBe('done')
    expect(statusText(game)).toBe('13 squares left')
  })
})

describe('solving', () => {
  it('solves the moment the last square completes every run', () => {
    const last = at(6, 3)
    const game = allBut(last)
    expect(isSolved(game)).toBe(false)
    const solved = enter(game, last, 3)
    expect(isSolved(solved)).toBe(true)
    expect(statusText(solved)).toBe('Solved!')
  })

  it('is not solved while a total is wrong, and is once it is fixed', () => {
    const last = at(6, 3)
    // 2 there leaves across 12 at 11 and down 15 at 14, with no repeat.
    const wrong = enter(allBut(last), last, 2)
    expect(squaresLeft(wrong)).toBe(0)
    expect(repeats(wrong).size).toBe(0)
    expect(isSolved(wrong)).toBe(false)
    expect(statusText(wrong)).toBe(
      'Every square is filled, but a total does not add up.',
    )
    expect(isSolved(enter(wrong, last, 3))).toBe(true)
  })

  it('accepts no more input once solved', () => {
    const solved = enter(allBut(at(6, 3)), at(6, 3), 3)
    expect(enter(solved, at(2, 5), 1)).toBe(solved)
    expect(erase(solved, at(2, 5))).toBe(solved)
  })
})

describe('status line', () => {
  it('counts squares left after every entry and erase', () => {
    let game = fresh()
    expect(statusText(game)).toBe('15 squares left')
    game = enter(game, at(2, 5), 6)
    expect(statusText(game)).toBe('14 squares left')
    game = erase(game, at(2, 5))
    expect(statusText(game)).toBe('15 squares left')
  })

  it('says "1 square left", not "1 squares left"', () => {
    expect(statusText(allBut(at(6, 3)))).toBe('1 square left')
  })

  it('mentions a repeat while there is one, and stops once fixed', () => {
    let game = play(fresh(), [3, 3, 5], [3, 6, 5])
    expect(statusText(game)).toBe('13 squares left — a digit repeats in a run')
    game = enter(game, at(3, 6), 4)
    expect(statusText(game)).toBe('13 squares left')
  })

  it('mentions a wrong total while there is one, and stops once fixed', () => {
    let game = play(fresh(), [2, 5, 1], [2, 6, 2])
    expect(statusText(game)).toBe('13 squares left — a total does not add up')
    game = enter(game, at(2, 5), 6)
    expect(statusText(game)).toBe('13 squares left')
  })

  it('mentions both problems together', () => {
    const game = play(
      fresh(),
      [2, 5, 4],
      [2, 6, 4],
      [3, 3, 9],
      [3, 4, 8],
      [3, 5, 7],
    )
    expect(statusText(game)).toBe(
      '10 squares left — a digit repeats in a run and a total does not add up',
    )
  })
})

describe('moving', () => {
  it('moves to the next white square in each direction', () => {
    const game = fresh()
    expect(move(game, at(3, 4), 'right')).toBe(at(3, 5))
    expect(move(game, at(3, 4), 'left')).toBe(at(3, 3))
    expect(move(game, at(3, 4), 'down')).toBe(at(4, 4))
    expect(move(game, at(3, 5), 'up')).toBe(at(2, 5))
  })

  it('jumps over dark squares in between', () => {
    // Row 4 of the doc's first Medium puzzle: .459.479.
    const medium = parsePuzzle(DOC_PUZZLES.medium[0], 'medium')
    const size = medium.board.size
    const game = newGame(medium)
    expect(move(game, at(4, 4, size), 'right')).toBe(at(4, 6, size))
    expect(move(game, at(4, 6, size), 'left')).toBe(at(4, 4, size))
  })

  it('stays put when there is no white square further on', () => {
    const game = fresh()
    expect(move(game, at(2, 6), 'right')).toBe(at(2, 6))
    expect(move(game, at(2, 6), 'up')).toBe(at(2, 6))
    expect(move(game, at(6, 3), 'down')).toBe(at(6, 3))
    expect(move(game, at(5, 2), 'left')).toBe(at(5, 2))
  })

  it('maps the arrow keys and nothing else', () => {
    expect(directionForKey('ArrowUp')).toBe('up')
    expect(directionForKey('ArrowDown')).toBe('down')
    expect(directionForKey('ArrowLeft')).toBe('left')
    expect(directionForKey('ArrowRight')).toBe('right')
    expect(directionForKey('Enter')).toBeNull()
  })
})

describe('highlighting', () => {
  it('lights nothing with no selection', () => {
    expect(highlight(fresh(), null, at(3, 4))).toBeNull()
  })

  it('tints both runs of the selected square and outlines their two clues', () => {
    const game = fresh()
    const selected = at(3, 4)
    expect(highlight(game, selected, selected)).toBe('selected')
    // Across 19 is row 3, columns 3 to 6; down 18 is column 4, rows 3 to 5.
    for (const square of [at(3, 3), at(3, 5), at(3, 6), at(4, 4), at(5, 4)]) {
      expect(highlight(game, selected, square)).toBe('run')
    }
    expect(highlight(game, selected, at(3, 2))).toBe('clue')
    expect(highlight(game, selected, at(2, 4))).toBe('clue')
    // Elsewhere, including a square holding the same digit, stays plain.
    expect(highlight(game, selected, at(4, 3))).toBeNull()
    expect(highlight(game, selected, at(2, 5))).toBeNull()
  })

  it('does not light other squares holding the same digit', () => {
    const game = play(fresh(), [3, 4, 2], [6, 2, 2])
    expect(highlight(game, at(3, 4), at(6, 2))).toBeNull()
  })
})

describe('labels', () => {
  it('names each white square, its digit or "empty", and its two totals', () => {
    const game = fresh()
    expect(describeSquare(game, at(2, 5))).toBe(
      'Row 2, column 5: empty. Across total 8, down total 30.',
    )
    expect(describeSquare(enter(game, at(2, 5), 6), at(2, 5))).toBe(
      'Row 2, column 5: 6. Across total 8, down total 30.',
    )
  })

  it('announces a repeat on the square', () => {
    const game = play(fresh(), [3, 3, 5], [3, 6, 5])
    expect(describeSquare(game, at(3, 3))).toBe(
      'Row 3, column 3: 5, repeats. Across total 19, down total 15.',
    )
  })

  it('names both totals of a clue square, with their marks', () => {
    let game = fresh()
    expect(describeClue(game, at(2, 4))).toBe('Clue: across 8; down 18')
    game = play(game, [2, 5, 6], [2, 6, 2])
    expect(describeClue(game, at(2, 4))).toBe(
      'Clue: across 8, adds up; down 18',
    )
    game = enter(game, at(2, 6), 1)
    expect(describeClue(game, at(2, 4))).toBe(
      'Clue: across 8, does not add up; down 18',
    )
  })

  it('reads one total from a clue square that shows one', () => {
    const game = fresh()
    expect(cluesAt(game, at(1, 5))).toEqual({
      down: runOf(game, 2, 5, 'down'),
    })
    expect(describeClue(game, at(1, 5))).toBe('Clue: down 30')
    expect(cluesAt(game, at(1, 1))).toEqual({})
  })
})
