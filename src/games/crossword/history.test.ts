import { describe, expect, it } from 'vitest'
import { clickSquare, erase, newGame, typeLetter, type Game } from './game'
import { analyse, type PuzzleSpec } from './grid'
import { filledIn } from './history'
import { PUZZLES } from './puzzles'

const PUZZLE = analyse(
  PUZZLES.find((spec) => spec.id === 'easy-1') as PuzzleSpec,
)
const FIRST = PUZZLE.answers.find((answer) => answer.direction === 'across')!

/** Types A into every square of the first across answer but the last. */
function almost(): Game {
  return FIRST.cells
    .slice(1)
    .reduce((game) => typeLetter(game, 'a'), newGame(PUZZLE))
}

describe('filledIn', () => {
  it('names an answer once its last square is filled, right or wrong', () => {
    const before = almost()
    const word = 'A'.repeat(FIRST.cells.length - 1)
    expect(filledIn(newGame(PUZZLE), before)).toEqual([])
    expect(filledIn(before, typeLetter(before, 'b'))).toEqual([
      `${FIRST.number} Across: ${word}B`,
    ])
  })

  it('names a full answer again only when a letter in it changes', () => {
    const full = clickSquare(typeLetter(almost(), 'b'), FIRST.cells[1])
    expect(filledIn(full, typeLetter(full, 'a'))).toEqual([])
    expect(filledIn(full, typeLetter(full, 'c'))).toHaveLength(1)
    expect(filledIn(full, erase(full))).toEqual([])
  })

  it('names both answers a crossing letter completes', () => {
    const solved = newGame(PUZZLE)
    const entries = PUZZLE.solution.map((letter) => letter ?? '')
    const at = FIRST.cells[0]
    const before = {
      ...solved,
      entries: entries.map((letter, cell) => (cell === at ? '' : letter)),
    }
    expect(filledIn(before, { ...solved, entries })).toHaveLength(2)
  })
})
