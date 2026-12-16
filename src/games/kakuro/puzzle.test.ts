import { describe, expect, it } from 'vitest'
import { DOC_PUZZLES, FALLBACKS, REFERENCE } from './fixtures'
import {
  boardOf,
  combinations,
  DIFFICULTIES,
  formatSolution,
  generate,
  hasUniqueSolution,
  isValidShape,
  parsePuzzle,
  randomFill,
  randomShape,
  reason,
  solve,
  solveByReasoning,
  solveWithoutGuessing,
  SPECS,
  type Board,
  type Puzzle,
  type PuzzleDifficulty,
  type Rng,
  type Value,
} from './puzzle'

const LEVELS: PuzzleDifficulty[] = ['easy', 'medium', 'hard']

/** A small seeded generator, so puzzles vary but stay reproducible. */
function seeded(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** Row and column, both from 1 -- the way the doc names squares. */
function at(board: Board, row: number, column: number): number {
  return (row - 1) * board.size + (column - 1)
}

function whiteCount(board: Board): number {
  return board.white.filter(Boolean).length
}

/** Every rule a finished grid must meet, checked from scratch. */
function isValidSolution(board: Board, solution: readonly Value[]): boolean {
  return board.runs.every((run) => {
    const digits = run.cells.map((c) => solution[c])
    if (digits.some((d) => d === null)) return false
    const sum = digits.reduce<number>((a, d) => a + (d ?? 0), 0)
    return sum === run.total && new Set(digits).size === digits.length
  })
}

function longestRun(board: Board): number {
  return Math.max(...board.runs.map((run) => run.cells.length))
}

describe('digit sets', () => {
  it('knows the totals that allow only one set', () => {
    expect(combinations(2, 3)).toEqual([[1, 2]])
    expect(combinations(2, 17)).toEqual([[8, 9]])
    expect(combinations(4, 30)).toEqual([[6, 7, 8, 9]])
    expect(combinations(3, 6)).toEqual([[1, 2, 3]])
  })

  it('lists every set for a middling total', () => {
    expect(combinations(2, 10)).toEqual([
      [1, 9],
      [2, 8],
      [3, 7],
      [4, 6],
    ])
  })

  it('has no set for a total out of reach', () => {
    expect(combinations(2, 2)).toEqual([])
    expect(combinations(2, 18)).toEqual([])
  })
})

describe('the board', () => {
  const puzzle = parsePuzzle(REFERENCE)
  const { board } = puzzle

  it('keeps the top row and left column dark', () => {
    for (let i = 0; i < board.size; i++) {
      expect(board.white[i]).toBe(false)
      expect(board.white[i * board.size]).toBe(false)
    }
  })

  it('reads the reference puzzle runs and totals', () => {
    const across = board.runs.filter((r) => r.direction === 'across')
    const down = board.runs.filter((r) => r.direction === 'down')
    expect(across.map((r) => r.total)).toEqual([8, 19, 24, 28, 12])
    expect(down.map((r) => r.total)).toEqual([30, 11, 15, 18, 17])
    expect(whiteCount(board)).toBe(15)
  })

  it('puts each clue just before its run', () => {
    for (const run of board.runs) {
      const step = run.direction === 'across' ? 1 : board.size
      expect(run.clue).toBe(run.cells[0] - step)
      expect(board.white[run.clue]).toBe(false)
    }
    // Row 2, column 4 carries both: across 8 and down 18.
    const clue = at(board, 2, 4)
    const totals = board.runs
      .filter((r) => r.clue === clue)
      .map((r) => `${r.direction} ${r.total}`)
    expect(totals).toEqual(['across 8', 'down 18'])
  })

  it('puts every white square in an across run and a down run of two or more', () => {
    board.white.forEach((w, i) => {
      if (!w) {
        expect(board.across[i]).toBe(-1)
        expect(board.down[i]).toBe(-1)
        return
      }
      expect(board.runs[board.across[i]].direction).toBe('across')
      expect(board.runs[board.down[i]].direction).toBe('down')
      expect(board.runs[board.across[i]].cells.length).toBeGreaterThan(1)
      expect(board.runs[board.down[i]].cells.length).toBeGreaterThan(1)
    })
  })

  it('round-trips through the shorthand', () => {
    expect(formatSolution(puzzle)).toEqual([...REFERENCE])
  })

  it('rejects a shape with a square standing alone', () => {
    // Row 2 holds a lone white square at column 2.
    const lone = parsePuzzle(['...', '.1.', '...']).board
    expect(isValidShape(lone.size, lone.white)).toBe(false)
    expect(isValidShape(board.size, board.white)).toBe(true)
  })

  it('rejects white squares on the top row or left column', () => {
    const white = [...board.white]
    white[1] = true
    expect(isValidShape(board.size, white)).toBe(false)
  })

  it('rejects a run longer than allowed', () => {
    expect(isValidShape(board.size, board.white, 3)).toBe(false)
    expect(isValidShape(board.size, board.white, 4)).toBe(true)
  })
})

describe('solving', () => {
  it('proves the reference puzzle has exactly one solution', () => {
    const puzzle = parsePuzzle(REFERENCE)
    const { solutions, complete } = solve(puzzle.board)
    expect(complete).toBe(true)
    expect(solutions).toEqual([puzzle.solution])
  })

  it('finishes the reference puzzle by reasoning alone, without guessing', () => {
    const puzzle = parsePuzzle(REFERENCE)
    expect(solveWithoutGuessing(puzzle.board)).toEqual(puzzle.solution)
  })

  it.each(
    Object.entries(DOC_PUZZLES).flatMap(([level, list]) =>
      list.map((rows, i) => [`${level} ${i + 1}`, rows] as const),
    ),
  )('proves the doc puzzle %s unique', (_, rows) => {
    expect(hasUniqueSolution(parsePuzzle(rows).board)).toBe(true)
  })

  it('finds both solutions of an ambiguous board', () => {
    // A 2x2 block where every run makes 3: 12/21 and 21/12 both work.
    const board = parsePuzzle(['...', '.12', '.21']).board
    const { solutions, complete } = solve(board)
    expect(complete).toBe(true)
    expect(solutions).toHaveLength(2)
    expect(hasUniqueSolution(board)).toBe(false)
  })

  it('finds no solution where the totals cannot be met', () => {
    // Change one total so it is out of reach for two squares.
    const { board } = parsePuzzle(['...', '.12', '.21'])
    const broken: Board = {
      ...board,
      runs: board.runs.map((r, i) => (i === 0 ? { ...r, total: 18 } : r)),
    }
    expect(solve(broken).solutions).toEqual([])
  })

  it('gives up rather than search without end', () => {
    const { board } = parsePuzzle(FALLBACKS.hard[0])
    const { complete, steps } = solve(board, 2, 1)
    expect(complete).toBe(false)
    expect(steps).toBe(1)
  })
})

describe('reasoning', () => {
  // A 2x2 block: across 3 (1, 2) over across 4 (1, 3); down 4 (1, 3) and
  // down 3 (2, 1). Row 2, column 2 is in "3" across and "4" down, whose sets
  // share only 1 -- the doc's second simplest deduction.
  const tiny = parsePuzzle(['...', '.12', '.31']).board

  it('places a digit two runs agree on', () => {
    const values = reason(tiny, 'easy')
    expect(values[at(tiny, 2, 2)]).toBe(1)
  })

  it('finishes a board the simplest deductions are enough for', () => {
    expect(solveByReasoning(tiny, 'easy')).toEqual(
      parsePuzzle(['...', '.12', '.31']).solution,
    )
  })

  it('needs the Medium arithmetic for some Medium puzzles', () => {
    // Medium is a superset of Easy's deductions, so it finishes anything Easy
    // does -- and some of its puzzles need the extra step.
    let needed = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { board, solution } = generate('medium', seeded(seed * 13))
      expect(solveByReasoning(board, 'medium')).toEqual(solution)
      if (solveByReasoning(board, 'easy') === null) needed++
    }
    expect(needed).toBeGreaterThan(0)
  })

  it('leaves squares empty rather than guess', () => {
    const board = parsePuzzle(['...', '.12', '.21']).board
    expect(reason(board, 'medium').every((v) => v === null)).toBe(true)
  })
})

describe('generation', () => {
  it('offers three difficulties, with no Very Easy', () => {
    expect(DIFFICULTIES.map((d) => d.id)).toEqual(LEVELS)
  })

  it('makes each step up a larger board: 6x6, then 8x8, then 10x10', () => {
    expect(LEVELS.map((l) => SPECS[l].size)).toEqual([6, 8, 10])
    for (const level of LEVELS) {
      expect(generate(level, seeded(3)).board.size).toBe(SPECS[level].size)
    }
  })

  it.each(LEVELS)(
    'gives every %s puzzle exactly one solution',
    (level) => {
      for (let seed = 1; seed <= 12; seed++) {
        const puzzle = generate(level, seeded(seed))
        const { solutions, complete } = solve(puzzle.board)
        expect(complete).toBe(true)
        expect(solutions).toEqual([puzzle.solution])
      }
    },
    20_000,
  )

  it.each(LEVELS)('keeps %s puzzles to their spec', (level) => {
    const spec = SPECS[level]
    for (let seed = 1; seed <= 12; seed++) {
      const puzzle: Puzzle = generate(level, seeded(seed * 31))
      const { board } = puzzle
      const n = whiteCount(board)
      expect(n).toBeGreaterThanOrEqual(spec.whites[0])
      expect(n).toBeLessThanOrEqual(spec.whites[1])
      expect(longestRun(board)).toBeLessThanOrEqual(spec.maxRun)
      expect(isValidShape(board.size, board.white, spec.maxRun)).toBe(true)
      expect(isValidSolution(board, puzzle.solution)).toBe(true)
      expect(puzzle.difficulty).toBe(level)
    }
  })

  it('makes Easy puzzles the simplest deductions can finish', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const puzzle = generate('easy', seeded(seed * 7))
      expect(solveByReasoning(puzzle.board, 'easy')).toEqual(puzzle.solution)
    }
  })

  it('makes Medium puzzles the Medium deductions can finish', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const puzzle = generate('medium', seeded(seed * 7))
      expect(solveByReasoning(puzzle.board, 'medium')).toEqual(puzzle.solution)
    }
  })

  it.each(LEVELS)(
    'makes a %s puzzle in well under a second',
    (level) => {
      // Generous, for a slow CI machine; a fast one takes a few milliseconds.
      for (let seed = 1; seed <= 5; seed++) {
        const start = performance.now()
        generate(level, seeded(seed * 1009))
        expect(performance.now() - start).toBeLessThan(1000)
      }
    },
    20_000,
  )

  it('does not repeat a puzzle twice in a row', () => {
    const rng = seeded(99)
    for (const level of LEVELS) {
      const first = formatSolution(generate(level, rng))
      const second = formatSolution(generate(level, rng))
      expect(second).not.toEqual(first)
    }
  })

  it('makes the same puzzle from the same random numbers', () => {
    expect(formatSolution(generate('medium', seeded(5)))).toEqual(
      formatSolution(generate('medium', seeded(5))),
    )
  })

  it('still returns a proven puzzle when the random numbers never vary', () => {
    for (const level of LEVELS) {
      const puzzle = generate(level, () => 0)
      expect(hasUniqueSolution(puzzle.board)).toBe(true)
    }
  })

  it.each(LEVELS)('keeps stored %s puzzles to the same standard', (level) => {
    for (const rows of FALLBACKS[level]) {
      const puzzle = parsePuzzle(rows, level)
      const spec = SPECS[level]
      expect(puzzle.board.size).toBe(spec.size)
      expect(isValidShape(spec.size, puzzle.board.white, spec.maxRun)).toBe(
        true,
      )
      expect(hasUniqueSolution(puzzle.board)).toBe(true)
      if (level !== 'hard') {
        expect(solveByReasoning(puzzle.board, level)).toEqual(puzzle.solution)
      }
    }
  })
})

describe('building blocks', () => {
  it('draws random shapes that are valid whenever it returns one', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const spec = SPECS.hard
      const white = randomShape(spec, seeded(seed))
      if (white) {
        expect(isValidShape(spec.size, white, spec.maxRun)).toBe(true)
      }
    }
  })

  it('fills a shape with no digit twice in a run', () => {
    const { board } = parsePuzzle(REFERENCE)
    const values = randomFill(board.size, board.white, seeded(4))
    expect(values).not.toBeNull()
    const filled = boardOf(board.size, values!)
    expect(isValidSolution(filled, values!)).toBe(true)
  })
})
