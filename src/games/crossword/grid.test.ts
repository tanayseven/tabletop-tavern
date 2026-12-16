import { describe, expect, it } from 'vitest'
import { analyse, problems, SIZES, type PuzzleSpec } from './grid'

/** Easy puzzle 1, the worked example the doc's test cases use. */
const EXAMPLE: PuzzleSpec = {
  id: 'example',
  level: 'easy',
  rows: ['ARC##', 'LURCH', 'SNARE', 'OTTER', '##EWE'],
  clues: {
    ARC: 'Curved path of a thrown ball',
    LURCH: 'Sudden jolt forward, as on a bus',
    SNARE: 'Trap for a small animal',
    OTTER: 'River swimmer that floats on its back',
    EWE: 'Female sheep',
    ALSO: 'In addition; too',
    RUNT: 'Smallest pup in the litter',
    CRATE: 'Wooden box for shipping fruit',
    CREW: 'Everyone working on a ship',
    HERE: 'Not there',
  },
}

/** Row and column, both from 1, on a 5x5 grid. */
function at(row: number, column: number): number {
  return (row - 1) * 5 + (column - 1)
}

describe('analyse', () => {
  const puzzle = analyse(EXAMPLE)

  it('numbers the squares that start an answer in reading order', () => {
    const numbered = puzzle.numbers
      .map((n, cell) => [cell, n] as const)
      .filter(([, n]) => n !== null)
    expect(numbered).toEqual([
      [at(1, 1), 1],
      [at(1, 2), 2],
      [at(1, 3), 3],
      [at(2, 1), 4],
      [at(2, 4), 5],
      [at(2, 5), 6],
      [at(3, 1), 7],
      [at(4, 1), 8],
      [at(5, 3), 9],
    ])
  })

  it('gives a square that starts both directions one number for both', () => {
    const one = puzzle.answers.filter((answer) => answer.number === 1)
    expect(one.map((a) => [a.direction, a.word])).toEqual([
      ['across', 'ARC'],
      ['down', 'ALSO'],
    ])
    expect(one[0].cells[0]).toBe(one[1].cells[0])
  })

  it('lists one clue per answer, Across then Down, in number order', () => {
    expect(
      puzzle.answers.map((a) => `${a.number}${a.direction[0]} ${a.word}`),
    ).toEqual([
      '1a ARC',
      '4a LURCH',
      '7a SNARE',
      '8a OTTER',
      '9a EWE',
      '1d ALSO',
      '2d RUNT',
      '3d CRATE',
      '5d CREW',
      '6d HERE',
    ])
    expect(puzzle.answers.every((a) => a.clue.length > 0)).toBe(true)
  })

  it('puts every white square in one Across and one Down answer', () => {
    puzzle.solution.forEach((letter, cell) => {
      if (letter === null) {
        expect(puzzle.across[cell]).toBe(-1)
        expect(puzzle.down[cell]).toBe(-1)
        return
      }
      const across = puzzle.answers[puzzle.across[cell]]
      const down = puzzle.answers[puzzle.down[cell]]
      expect(across.direction).toBe('across')
      expect(down.direction).toBe('down')
      expect(across.cells).toContain(cell)
      expect(down.cells).toContain(cell)
      expect(across.word.length).toBeGreaterThanOrEqual(3)
      expect(down.word.length).toBeGreaterThanOrEqual(3)
    })
  })

  it('marks the black squares', () => {
    expect(puzzle.solution[at(1, 4)]).toBeNull()
    expect(puzzle.solution[at(5, 1)]).toBeNull()
    expect(puzzle.solution[at(1, 1)]).toBe('A')
  })
})

describe('problems', () => {
  it('passes a well-formed puzzle', () => {
    expect(problems(EXAMPLE)).toEqual([])
  })

  it('catches black squares that are not symmetric', () => {
    const spec = {
      ...EXAMPLE,
      rows: ['ARC##', 'LURCH', 'SNARE', 'OTTER', '#HEWE'],
    }
    expect(problems(spec)).toContain('the black squares are not symmetric')
  })

  it('catches an answer under three letters', () => {
    const spec: PuzzleSpec = {
      ...EXAMPLE,
      rows: ['AR#CH', 'LURCH', 'SNARE', 'OTTER', 'HC#WE'],
    }
    expect(problems(spec).some((p) => p.includes('under 3 letters'))).toBe(true)
  })

  it('catches a white square that is in only one answer', () => {
    // A 1-letter Down at the centre of row 1 between two blacks.
    const spec: PuzzleSpec = {
      ...EXAMPLE,
      rows: ['ARCAB', '#####', 'SNARE', '#####', 'BACRA'],
    }
    expect(
      problems(spec).some((p) =>
        p.includes('not in both an Across and a Down'),
      ),
    ).toBe(true)
  })

  it('catches white squares that are not joined up', () => {
    const spec: PuzzleSpec = {
      id: 'split',
      level: 'easy',
      rows: ['ABC##', 'DEF##', 'GHI##', '#####', '##JKL'],
      clues: {},
    }
    expect(problems(spec)).toContain('the white squares are not joined up')
  })

  it('catches a repeated answer', () => {
    // CAT reads both across and down from the top-left square.
    const spec: PuzzleSpec = {
      id: 'repeat',
      level: 'easy',
      rows: ['CAT##', 'A####', 'T####', '#####', '#####'],
      clues: { CAT: 'Pet that purrs' },
    }
    expect(problems(spec)).toContain('an answer is repeated')
  })

  it('catches a missing clue and a clue with no answer', () => {
    const clues = { ...EXAMPLE.clues, STRAY: 'Lost' } as Record<string, string>
    delete clues.EWE
    const found = problems({ ...EXAMPLE, clues })
    expect(found).toContain('EWE has no clue')
    expect(found).toContain('the clue for STRAY has no answer')
  })

  it('catches a grid of the wrong size for its level', () => {
    expect(problems({ ...EXAMPLE, level: 'medium' })).toContain(
      `a medium grid is ${SIZES.medium} squares a side`,
    )
  })

  it('catches a square holding something other than A to Z', () => {
    const spec = {
      ...EXAMPLE,
      rows: ['ARC##', 'LURCH', 'SN4RE', 'OTTER', '##EWE'],
    }
    expect(problems(spec)).toContain(
      'a square holds something other than A to Z or #',
    )
  })
})
