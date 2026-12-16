import { describe, expect, it } from 'vitest'
import { analyse, problems, SIZES, type Level } from './grid'
import { puzzlesFor } from './library'
import { PUZZLES } from './puzzles'
import { APPROVED_WORDS } from './words'

const LEVELS: readonly Level[] = ['easy', 'medium', 'hard']

describe('the puzzle library', () => {
  it.each(PUZZLES.map((spec) => [spec.id, spec] as const))(
    '%s is well formed',
    (_id, spec) => {
      expect(problems(spec)).toEqual([])
    },
  )

  it.each(PUZZLES.map((spec) => [spec.id, spec] as const))(
    'every answer in %s is on the reviewed word list',
    (_id, spec) => {
      const unknown = analyse(spec)
        .answers.map((answer) => answer.word)
        .filter((word) => !APPROVED_WORDS.has(word))
      expect(unknown).toEqual([])
    },
  )

  it('has unique ids', () => {
    const ids = PUZZLES.map((spec) => spec.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(LEVELS)('offers at least ten %s puzzles', (level) => {
    expect(puzzlesFor(level).length).toBeGreaterThanOrEqual(10)
  })

  it('sizes each level as the doc says: 5x5, 7x7 and 9x9', () => {
    expect(SIZES).toEqual({ easy: 5, medium: 7, hard: 9 })
    for (const spec of PUZZLES) {
      expect(spec.rows.length).toBe(SIZES[spec.level])
    }
  })

  it('gives Easy about ten answers, Medium about twenty, Hard about thirty', () => {
    const counts = (level: Level) =>
      puzzlesFor(level).map((spec) => analyse(spec).answers.length)
    for (const n of counts('easy')) expect(n).toBeGreaterThanOrEqual(9)
    for (const n of counts('easy')) expect(n).toBeLessThanOrEqual(12)
    for (const n of counts('medium')) expect(n).toBeGreaterThanOrEqual(16)
    for (const n of counts('medium')) expect(n).toBeLessThanOrEqual(24)
    for (const n of counts('hard')) expect(n).toBeGreaterThanOrEqual(26)
    for (const n of counts('hard')) expect(n).toBeLessThanOrEqual(34)
  })

  it('gives every Hard puzzle an answer that runs the full width or height', () => {
    for (const spec of puzzlesFor('hard')) {
      const longest = Math.max(
        ...analyse(spec).answers.map((answer) => answer.word.length),
      )
      expect(longest, spec.id).toBe(9)
    }
  })

  it('keeps every clue short enough for two lines of the clue bar', () => {
    // About 40 characters a line at the minimum window, less the "12 Across: "
    // prefix the bar adds.
    for (const spec of PUZZLES) {
      for (const clue of Object.values(spec.clues)) {
        expect(clue.length, clue).toBeLessThanOrEqual(64)
      }
    }
  })

  it('never puts an answer inside its own clue', () => {
    for (const spec of PUZZLES) {
      for (const [word, clue] of Object.entries(spec.clues)) {
        expect(
          clue.toUpperCase().split(/[^A-Z]+/),
          `${spec.id}: ${word}`,
        ).not.toContain(word)
      }
    }
  })
})
