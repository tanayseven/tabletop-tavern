import { describe, expect, it } from 'vitest'
import {
  cancel,
  commandForKey,
  describeCell,
  foundCells,
  isSolved,
  move,
  newGame,
  progressText,
  select,
  statusText,
  tap,
  type Game,
} from './game'
import { parsePuzzle } from './puzzle'

/**
 * The Easy kitchen puzzle from the design doc's test cases, by hand: KETTLE
 * across row 1, SPOON down column 8, BREAD across row 4, PLATE down column 4
 * (crossing BREAD at its A), WHISK across row 8 and OVEN down column 1. The
 * filler is letters that spell nothing.
 */
const KITCHEN = parsePuzzle(
  [
    'QKETTLEZ',
    'JUXPMGYS',
    'ZQJLUXMP',
    'BREADZJO',
    'OQXTGUZO',
    'VJMEZQXN',
    'EUZGJMQY',
    'NXWHISKJ',
  ],
  ['KETTLE', 'SPOON', 'BREAD', 'PLATE', 'WHISK', 'OVEN'],
)

/** STORM down and right from the top left, FROST up and right through it. */
const WEATHER = parsePuzzle(
  ['SQJXT', 'ZTUSQ', 'JXOZU', 'QRJRX', 'FUZJM'],
  ['STORM', 'FROST'],
  'medium',
  'Weather',
)

/**
 * ANCHOR right to left along the bottom, CORAL upwards in column 1, and
 * DOLPHIN up and left from the bottom-right corner.
 */
const SEA = parsePuzzle(
  ['NQJXZUY', 'LIZQJXM', 'AUHYQZJ', 'RXQPUJQ', 'OJZXLYX', 'CYUJQOZ', 'ROHCNAD'],
  ['ANCHOR', 'CORAL', 'DOLPHIN'],
  'hard',
  'At sea',
)

/** The cell at `row`, `column`, counting from 1 as the doc does. */
function at(game: Game, row: number, column: number): number {
  return (row - 1) * game.puzzle.size + (column - 1)
}

/** Taps two letters, given as [row, column] pairs counted from 1. */
function find(game: Game, from: [number, number], to: [number, number]): Game {
  return tap(tap(game, at(game, ...from)), at(game, ...to))
}

describe('selecting words', () => {
  it('finds a word by tapping its first letter, then its last', () => {
    const g = find(newGame(KITCHEN), [1, 2], [1, 7])
    expect(g.found).toEqual(['KETTLE'])
    expect(statusText(g)).toBe('Found KETTLE! 1 of 6 words.')
  })

  it('also finds it from the last letter first', () => {
    const g = find(newGame(KITCHEN), [1, 7], [1, 2])
    expect(g.found).toEqual(['KETTLE'])
  })

  it('lets a crossing word use a letter already found', () => {
    let g = find(newGame(KITCHEN), [4, 1], [4, 5]) // BREAD
    g = find(g, [2, 4], [6, 4]) // PLATE, through BREAD's A
    expect(g.found).toEqual(['BREAD', 'PLATE'])
  })

  it('cancels when the start letter is tapped again', () => {
    const g0 = newGame(KITCHEN)
    const started = tap(g0, at(g0, 1, 2))
    expect(started.start).toBe(at(g0, 1, 2))

    const g = tap(started, at(g0, 1, 2))
    expect(g.start).toBeNull()
    expect(g.found).toEqual([])
    expect(statusText(g)).toBe('Selection cancelled.')
  })

  it('rejects a selection that is not a straight line', () => {
    const g = find(newGame(KITCHEN), [1, 2], [3, 3])
    expect(g.found).toEqual([])
    expect(g.start).toBeNull()
    expect(statusText(g)).toMatch(/straight lines only/)
  })

  it('rejects a straight line that is not a listed word', () => {
    const g = find(newGame(KITCHEN), [2, 1], [2, 3])
    expect(g.found).toEqual([])
    expect(g.start).toBeNull()
    expect(statusText(g)).toBe(
      'No word from the list runs from row 2, column 1 (J) to row 2, column 3 (X).',
    )
  })

  it('does not accept part of a word', () => {
    const g = find(newGame(KITCHEN), [1, 2], [1, 6]) // KETTL
    expect(g.found).toEqual([])
    expect(g.last.kind).toBe('none')
  })

  it('does not accept a word plus extra letters', () => {
    const g = find(newGame(KITCHEN), [1, 1], [1, 7]) // QKETTLE
    expect(g.found).toEqual([])
    expect(g.last.kind).toBe('none')
  })

  it('changes nothing when a found word is selected again', () => {
    const once = find(newGame(KITCHEN), [1, 2], [1, 7])
    const twice = find(once, [1, 7], [1, 2])
    expect(twice.found).toEqual(['KETTLE'])
    expect(statusText(twice)).toBe('You have already found KETTLE.')
  })

  it('finds a diagonal word going down and right (Medium)', () => {
    const g = find(newGame(WEATHER), [1, 1], [5, 5])
    expect(g.found).toEqual(['STORM'])
  })

  it('finds a diagonal word going up and right (Medium)', () => {
    const g = find(newGame(WEATHER), [5, 1], [1, 5])
    expect(g.found).toEqual(['FROST'])
  })

  it('finds a word written backwards (Hard)', () => {
    // ANCHOR's first letter is at the right-hand end of the bottom row.
    const g = find(newGame(SEA), [7, 6], [7, 1])
    expect(g.found).toEqual(['ANCHOR'])
  })

  it('finds a word reading upwards (Hard)', () => {
    const g = find(newGame(SEA), [6, 1], [2, 1])
    expect(g.found).toEqual(['CORAL'])
  })

  it('finds a diagonal word reading up and left (Hard)', () => {
    const g = find(newGame(SEA), [7, 7], [1, 1])
    expect(g.found).toEqual(['DOLPHIN'])
  })

  it('finds a word by a drag from one end to the other', () => {
    const g0 = newGame(KITCHEN)
    const g = select(g0, at(g0, 8, 3), at(g0, 8, 7))
    expect(g.found).toEqual(['WHISK'])
  })

  it('drops a started selection when a drag finishes a word', () => {
    const g0 = tap(newGame(KITCHEN), 0)
    const g = select(g0, at(g0, 8, 3), at(g0, 8, 7))
    expect(g.start).toBeNull()
    expect(g.found).toEqual(['WHISK'])
  })
})

describe('Escape', () => {
  it('cancels a started selection', () => {
    const g = cancel(tap(newGame(KITCHEN), 5))
    expect(g.start).toBeNull()
    expect(statusText(g)).toBe('Selection cancelled.')
  })

  it('does nothing when no selection is under way', () => {
    const g = newGame(KITCHEN)
    expect(cancel(g)).toBe(g)
  })
})

describe('status line and word list', () => {
  it('starts with nothing found', () => {
    const g = newGame(KITCHEN)
    expect(g.found).toEqual([])
    expect(progressText(g)).toBe('In the kitchen — 0 of 6 found')
    expect(statusText(g)).toBe(
      "Find 6 words. Tap a word's first letter, then its last.",
    )
  })

  it('names the start letter', () => {
    const g0 = newGame(KITCHEN)
    const g = tap(g0, at(g0, 1, 2))
    expect(statusText(g)).toBe(
      "Started at row 1, column 2 (K). Tap the word's last letter, or this one again to cancel.",
    )
  })

  it('counts found words in the heading', () => {
    const g = find(newGame(KITCHEN), [1, 2], [1, 7])
    expect(progressText(g)).toBe('In the kitchen — 1 of 6 found')
  })
})

describe('cell labels', () => {
  it('name the row, column and letter, and whether found', () => {
    const g0 = newGame(KITCHEN)
    expect(describeCell(g0, at(g0, 1, 2))).toBe('Row 1, column 2, K')

    const g = find(g0, [1, 2], [1, 7])
    expect(describeCell(g, at(g, 1, 2))).toBe('Row 1, column 2, K, found')
    expect(describeCell(g, at(g, 2, 2))).toBe('Row 2, column 2, U')
  })

  it('mark the selection start', () => {
    const g0 = newGame(KITCHEN)
    const g = tap(g0, at(g0, 3, 3))
    expect(describeCell(g, at(g, 3, 3))).toBe(
      'Row 3, column 3, J, selection start',
    )
  })

  it('cover exactly the found words', () => {
    const g = find(newGame(KITCHEN), [5, 1], [8, 1]) // OVEN
    expect([...foundCells(g)].sort((a, b) => a - b)).toEqual([32, 40, 48, 56])
  })
})

describe('finishing', () => {
  function solveKitchen(): Game {
    let g = newGame(KITCHEN)
    for (const p of KITCHEN.placements) {
      g = tap(tap(g, p.cells[0]), p.cells[p.cells.length - 1])
    }
    return g
  }

  it('solves the puzzle with the last word', () => {
    const g = solveKitchen()
    expect(isSolved(g)).toBe(true)
    expect(statusText(g)).toBe('All 6 words found. Puzzle solved!')
  })

  it('is not solved one word short', () => {
    let g = newGame(KITCHEN)
    for (const p of KITCHEN.placements.slice(1)) {
      g = tap(tap(g, p.cells[0]), p.cells[p.cells.length - 1])
    }
    expect(isSolved(g)).toBe(false)
  })

  it('ignores taps, drags and Escape once solved', () => {
    const g = solveKitchen()
    expect(tap(g, 10)).toBe(g)
    expect(select(g, 0, 7)).toBe(g)
    expect(cancel(g)).toBe(g)
  })
})

describe('keyboard', () => {
  it('maps arrows, Enter, Space and Escape', () => {
    expect(commandForKey('ArrowUp')).toEqual({ kind: 'move', direction: 'up' })
    expect(commandForKey('ArrowRight')).toEqual({
      kind: 'move',
      direction: 'right',
    })
    expect(commandForKey('Enter')).toEqual({ kind: 'mark' })
    expect(commandForKey(' ')).toEqual({ kind: 'mark' })
    expect(commandForKey('Escape')).toEqual({ kind: 'cancel' })
    expect(commandForKey('a')).toBeNull()
  })

  it('moves between letters and stops at the edges', () => {
    expect(move(0, 'right', 8)).toBe(1)
    expect(move(0, 'down', 8)).toBe(8)
    expect(move(0, 'up', 8)).toBe(0)
    expect(move(0, 'left', 8)).toBe(0)
    expect(move(7, 'right', 8)).toBe(7)
    expect(move(63, 'down', 8)).toBe(63)
  })
})
