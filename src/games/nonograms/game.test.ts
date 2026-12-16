import { describe, expect, it } from 'vitest'
import {
  commandForKey,
  describeCell,
  describeClue,
  guideAfter,
  isSolved,
  lineState,
  lineStates,
  mark,
  move,
  newGame,
  statusText,
  type Action,
  type Game,
  type Mark,
} from './game'
import { parsePuzzle, REFERENCE_PUZZLE } from './puzzle'

/** `'#'` shaded, `'x'` crossed, `'.'` blank -- one string per row. */
function marks(rows: readonly string[]): Mark[] {
  return rows.flatMap((row) =>
    [...row].map((ch) =>
      ch === '#' ? 'shaded' : ch === 'x' ? 'crossed' : 'blank',
    ),
  )
}

/** The reference puzzle with the marks given. */
function withMarks(rows: readonly string[]): Game {
  return { puzzle: REFERENCE_PUZZLE, marks: marks(rows) }
}

/** The reference puzzle's answer: a little house. */
const HOUSE = ['..#..', '.###.', '#####', '.#.#.', '.###.']

function apply(game: Game, steps: [number, Action][]): Game {
  return steps.reduce((g, [cell, action]) => mark(g, cell, action), game)
}

describe('mark', () => {
  const start = newGame(REFERENCE_PUZZLE)

  it('starts every cell blank', () => {
    expect(start.marks).toHaveLength(25)
    expect(start.marks.every((m) => m === 'blank')).toBe(true)
  })

  it('shades a blank cell with Shade, and a second tap makes it blank', () => {
    const once = mark(start, 0, 'shade')
    expect(once.marks[0]).toBe('shaded')
    expect(mark(once, 0, 'shade').marks[0]).toBe('blank')
  })

  it('crosses a blank cell with Cross, and a second tap makes it blank', () => {
    const once = mark(start, 0, 'cross')
    expect(once.marks[0]).toBe('crossed')
    expect(mark(once, 0, 'cross').marks[0]).toBe('blank')
  })

  it('replaces a cross with a shade, and a shade with a cross', () => {
    const crossed = mark(start, 3, 'cross')
    expect(mark(crossed, 3, 'shade').marks[3]).toBe('shaded')
    const shaded = mark(start, 3, 'shade')
    expect(mark(shaded, 3, 'cross').marks[3]).toBe('crossed')
  })

  it('clears a cell whatever it holds', () => {
    expect(mark(mark(start, 1, 'shade'), 1, 'clear').marks[1]).toBe('blank')
    expect(mark(mark(start, 1, 'cross'), 1, 'clear').marks[1]).toBe('blank')
  })

  it('leaves the game it was given untouched', () => {
    mark(start, 0, 'shade')
    expect(start.marks[0]).toBe('blank')
  })

  it('returns the same game for a mark that changes nothing', () => {
    expect(mark(start, 0, 'clear')).toBe(start)
    expect(mark(start, 99, 'shade')).toBe(start)
  })

  it('accepts no more marks once solved', () => {
    const solved = withMarks(HOUSE)
    expect(isSolved(solved)).toBe(true)
    expect(mark(solved, 0, 'shade')).toBe(solved)
    expect(mark(solved, 2, 'clear')).toBe(solved)
  })
})

describe('lineState', () => {
  it('matches a line whose shaded cells form exactly its runs', () => {
    expect(lineState([3, 1], marks(['###.#']))).toBe('matched')
  })

  it('matches a line with its runs in the wrong place', () => {
    // Clue "2" is in cells 0-1 in the answer; shading 3-4 still matches.
    expect(lineState([2], marks(['...##']))).toBe('matched')
  })

  it('never lets crosses complete a line', () => {
    expect(lineState([0], marks(['xxxxx']))).toBe('matched')
    expect(lineState([1], marks(['xxxxx']))).toBe('open')
  })

  it('treats a crossed cell as blank inside a run', () => {
    expect(lineState([3], marks(['#x#..']))).toBe('open')
  })

  it('matches the clue 0 from the start', () => {
    expect(lineState([0], marks(['.....']))).toBe('matched')
  })

  it('flags a line holding more shaded cells than its clue adds up to', () => {
    expect(lineState([1, 1], marks(['###..']))).toBe('over')
    expect(lineState([0], marks(['..#..']))).toBe('over')
  })

  it('does not point out a wrong cell that breaks no count', () => {
    // Clue "3 1": three shaded cells in the wrong places is merely open.
    expect(lineState([3, 1], marks(['#.#.#']))).toBe('open')
  })
})

describe('lineStates and isSolved', () => {
  it('compares the reference house line by line', () => {
    const half = withMarks(['..#..', '.###.', '.....', '.....', '.....'])
    const { rows } = lineStates(half)
    expect(rows).toEqual(['matched', 'matched', 'open', 'open', 'open'])
  })

  it('solves the moment the last needed cell is shaded, without crosses', () => {
    const missing = withMarks(['..#..', '.###.', '#####', '.#.#.', '.##..'])
    expect(isSolved(missing)).toBe(false)
    expect(isSolved(mark(missing, 23, 'shade'))).toBe(true)
  })

  it('ignores crosses when checking a solve', () => {
    expect(
      isSolved(withMarks(['xx#xx', 'x###x', '#####', 'x#x#x', 'x###x'])),
    ).toBe(true)
  })

  it('accepts any grid that matches every clue, not only the stored answer', () => {
    // Two solutions to the same clues: the stored answer is one diagonal,
    // the player shades the other. Every clue matches, so it is solved.
    const puzzle = parsePuzzle(['#.', '.#'])
    const other: Game = { puzzle, marks: marks(['.#', '#.']) }
    expect(isSolved(other)).toBe(true)
  })
})

describe('statusText', () => {
  it('counts the matched rows and columns', () => {
    const game = withMarks(['..#..', '.###.', '.....', '.....', '.....'])
    // Rows 1 and 2 match. No column does: each is still missing cells.
    expect(statusText(game)).toBe(
      '2 of 5 rows and 0 of 5 columns match their clues.',
    )
  })

  it('updates after every mark', () => {
    const start = newGame(REFERENCE_PUZZLE)
    expect(statusText(start)).toBe(
      '0 of 5 rows and 0 of 5 columns match their clues.',
    )
    // Row 1 and column 1 both have the clue "1": a single shaded cell where
    // they cross matches both, though it is not where the answer has it.
    expect(statusText(mark(start, 0, 'shade'))).toBe(
      '1 of 5 rows and 1 of 5 columns match their clues.',
    )
  })

  it('warns while a line is over-full, and stops once it is fixed', () => {
    const start = newGame(REFERENCE_PUZZLE)
    const over = apply(start, [
      [0, 'shade'],
      [1, 'shade'],
    ])
    expect(statusText(over)).toMatch(/A line has too many shaded cells\.$/)
    expect(statusText(mark(over, 1, 'clear'))).not.toMatch(/too many/)
  })

  it('says "Solved!" alone when solved', () => {
    expect(statusText(withMarks(HOUSE))).toBe('Solved!')
  })
})

describe('labels', () => {
  it('names each cell by row, column and state', () => {
    const game = apply(newGame(REFERENCE_PUZZLE), [
      [0, 'shade'],
      [6, 'cross'],
    ])
    expect(describeCell(game, 0)).toBe('Row 1, column 1, shaded')
    expect(describeCell(game, 6)).toBe('Row 2, column 2, crossed')
    expect(describeCell(game, 24)).toBe('Row 5, column 5, blank')
  })

  it('names each clue with its numbers and its state', () => {
    expect(describeClue('row', 0, [3, 1], 'open')).toBe('Row 1 clue: 3 1')
    expect(describeClue('column', 2, [5], 'matched')).toBe(
      'Column 3 clue: 5, matched',
    )
    expect(describeClue('row', 4, [1], 'over')).toBe(
      'Row 5 clue: 1, too many shaded cells',
    )
  })
})

describe('keyboard', () => {
  it('maps S, X, Backspace, Delete and the arrows', () => {
    expect(commandForKey('s')).toEqual({ kind: 'mark', action: 'shade' })
    expect(commandForKey('S')).toEqual({ kind: 'mark', action: 'shade' })
    expect(commandForKey('x')).toEqual({ kind: 'mark', action: 'cross' })
    expect(commandForKey('X')).toEqual({ kind: 'mark', action: 'cross' })
    expect(commandForKey('Backspace')).toEqual({
      kind: 'mark',
      action: 'clear',
    })
    expect(commandForKey('Delete')).toEqual({ kind: 'mark', action: 'clear' })
    expect(commandForKey('ArrowLeft')).toEqual({
      kind: 'move',
      direction: 'left',
    })
  })

  it('does nothing for any other key', () => {
    for (const key of ['a', 'z', '1', 'Tab', 'Escape', 'Home', 'c']) {
      expect(commandForKey(key)).toBeNull()
    }
  })

  it('moves one cell at a time and stops at the edges', () => {
    expect(move(0, 'right', 5)).toBe(1)
    expect(move(0, 'down', 5)).toBe(5)
    expect(move(0, 'left', 5)).toBe(0)
    expect(move(0, 'up', 5)).toBe(0)
    expect(move(4, 'right', 5)).toBe(4)
    expect(move(24, 'down', 5)).toBe(24)
    expect(move(12, 'up', 5)).toBe(7)
  })
})

describe('guideAfter', () => {
  it('draws a heavier line every five cells, or four on the 8 by 8', () => {
    const lines = (size: number) =>
      Array.from({ length: size }, (_, i) => i).filter((i) =>
        guideAfter(size, i),
      )
    expect(lines(5)).toEqual([])
    expect(lines(8)).toEqual([3])
    expect(lines(10)).toEqual([4])
  })
})
