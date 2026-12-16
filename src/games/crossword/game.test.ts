import { describe, expect, it } from 'vitest'
import {
  actionForKey,
  apply,
  arrow,
  clear,
  clickSquare,
  currentAnswer,
  emptyCount,
  erase,
  isAnswerFilled,
  isSolved,
  newGame,
  selectAnswer,
  squareLabel,
  statusKind,
  statusText,
  stepClue,
  toggleDirection,
  typeLetter,
  type Game,
} from './game'
import { analyse, type PuzzleSpec } from './grid'
import { PUZZLES } from './puzzles'

/**
 * Easy puzzle 1, the doc's worked example:
 *
 *   A R C # #
 *   L U R C H
 *   S N A R E
 *   O T T E R
 *   # # E W E
 */
const SPEC = PUZZLES.find((spec) => spec.id === 'easy-1') as PuzzleSpec
const PUZZLE = analyse(SPEC)

/** Row and column, both from 1, on the 5x5 grid. */
function at(row: number, column: number): number {
  return (row - 1) * 5 + (column - 1)
}

function fresh(): Game {
  return newGame(PUZZLE)
}

function type(game: Game, letters: string): Game {
  return [...letters].reduce(typeLetter, game)
}

/** The index into `answers` of `number` Across or Down. */
function answerIndex(number: number, direction: 'across' | 'down'): number {
  return PUZZLE.answers.findIndex(
    (a) => a.number === number && a.direction === direction,
  )
}

/** Every square filled from the solution, except `except`. */
function filledBut(...except: number[]): Game {
  const entries = PUZZLE.solution.map((letter, cell) =>
    letter === null || except.includes(cell) ? '' : letter,
  )
  return { ...fresh(), entries }
}

describe('a new game', () => {
  it('starts on the first square of 1 Across, direction Across', () => {
    const game = fresh()
    expect(game.selected).toBe(at(1, 1))
    expect(game.direction).toBe('across')
    expect(currentAnswer(game).word).toBe('ARC')
  })

  it('starts empty and counts every white square', () => {
    const game = fresh()
    expect(game.entries.every((letter) => letter === '')).toBe(true)
    expect(emptyCount(game)).toBe(21)
    expect(statusText(game)).toBe('21 squares left to fill.')
  })

  it('starts on 1 Across wherever its first square is', () => {
    // Easy puzzle 2 opens with two black squares: ##WAD.
    const spec = PUZZLES.find((p) => p.id === 'easy-2') as PuzzleSpec
    const game = newGame(analyse(spec))
    expect(currentAnswer(game).word).toBe('WAD')
    expect(game.selected).toBe(at(1, 3))
  })
})

describe('selecting', () => {
  it('selects a clicked white square and keeps the direction', () => {
    const game = clickSquare(fresh(), at(3, 3))
    expect(game.selected).toBe(at(3, 3))
    expect(game.direction).toBe('across')
    expect(currentAnswer(game).word).toBe('SNARE')
  })

  it('switches direction when the selected square is clicked again', () => {
    const game = clickSquare(fresh(), at(1, 1))
    expect(game.selected).toBe(at(1, 1))
    expect(game.direction).toBe('down')
    expect(currentAnswer(game).word).toBe('ALSO')
  })

  it('ignores clicks on black squares', () => {
    const game = fresh()
    expect(clickSquare(game, at(1, 4))).toBe(game)
    expect(clickSquare(game, at(5, 1))).toBe(game)
  })

  it('selects a clue at its first empty square, or its first if full', () => {
    let game = typeLetter(clickSquare(fresh(), at(2, 1)), 'L')

    game = selectAnswer(game, answerIndex(1, 'down'))
    expect(game.direction).toBe('down')
    expect(game.selected).toBe(at(1, 1))

    // 4 Across already has its L, so the first empty square is the second.
    game = selectAnswer(game, answerIndex(4, 'across'))
    expect(game.direction).toBe('across')
    expect(game.selected).toBe(at(2, 2))

    game = type(game, 'URCH')
    game = selectAnswer(game, answerIndex(1, 'across'))
    game = selectAnswer(game, answerIndex(4, 'across'))
    expect(game.selected).toBe(at(2, 1))
  })

  it('goes through Across then Down with next, and wraps around', () => {
    let game = fresh()
    const seen: string[] = []
    for (let i = 0; i < PUZZLE.answers.length; i++) {
      seen.push(`${currentAnswer(game).number}${currentAnswer(game).direction}`)
      game = stepClue(game, 1)
    }
    expect(seen).toEqual(
      PUZZLE.answers.map((answer) => `${answer.number}${answer.direction}`),
    )
    // Round again to the start.
    expect(currentAnswer(game).word).toBe('ARC')
    expect(game.selected).toBe(at(1, 1))
  })

  it('goes back from the first Across to the last Down with previous', () => {
    const game = stepClue(fresh(), -1)
    expect(currentAnswer(game).word).toBe('HERE')
    expect(game.direction).toBe('down')
    expect(game.selected).toBe(at(2, 5))
  })

  it('switches direction on the same square', () => {
    const game = toggleDirection(fresh())
    expect(game.selected).toBe(at(1, 1))
    expect(game.direction).toBe('down')
  })
})

describe('arrows', () => {
  it('moves along the current direction', () => {
    const game = arrow(fresh(), 'right')
    expect(game.selected).toBe(at(1, 2))
  })

  it('does not move when only black squares lie before the edge', () => {
    // Row 1 is ARC then two blacks; column 1 is ALSO then a black.
    const across = clickSquare(fresh(), at(1, 3))
    expect(arrow(across, 'right')).toBe(across)

    const down = toggleDirection(clickSquare(fresh(), at(4, 1)))
    expect(arrow(down, 'down')).toBe(down)
  })

  it('jumps a black square to reach the white beyond it', () => {
    const spec: PuzzleSpec = {
      ...SPEC,
      id: 'gap',
      level: 'medium',
      rows: [
        'LED#APE',
        'IVY#NAG',
        'PENDING',
        '##AIM##',
        'DESPAIR',
        'ART#TOE',
        'BAY#END',
      ],
    }
    let game = newGame(analyse(spec))
    game = arrow(game, 'right')
    game = arrow(game, 'right')
    expect(game.selected).toBe(2)
    game = arrow(game, 'right')
    expect(game.selected).toBe(4) // over the black at column 4
  })

  it('does nothing at the edge', () => {
    const game = fresh()
    expect(arrow(game, 'left')).toBe(game)
  })

  it('switches direction first when the arrow crosses it', () => {
    let game = arrow(fresh(), 'down')
    expect(game.selected).toBe(at(1, 1))
    expect(game.direction).toBe('down')
    game = arrow(game, 'down')
    expect(game.selected).toBe(at(2, 1))
  })
})

describe('typing', () => {
  it('fills the selected square in capitals and moves to the next empty one', () => {
    const game = typeLetter(fresh(), 'a')
    expect(game.entries[at(1, 1)]).toBe('A')
    expect(game.selected).toBe(at(1, 2))
  })

  it('skips squares that are already filled', () => {
    let game = clickSquare(fresh(), at(2, 3))
    game = typeLetter(game, 'R')
    game = clickSquare(game, at(2, 1))
    game = typeLetter(game, 'L')
    expect(game.selected).toBe(at(2, 2))
    game = typeLetter(game, 'U')
    expect(game.selected).toBe(at(2, 4)) // over the R
  })

  it('looks back to the start of the answer after the end', () => {
    let game = clickSquare(fresh(), at(1, 2))
    game = typeLetter(game, 'R')
    game = typeLetter(game, 'C')
    expect(game.selected).toBe(at(1, 1))
  })

  it('replaces the letter in a filled square', () => {
    let game = typeLetter(fresh(), 'Z')
    game = clickSquare(game, at(1, 1))
    game = typeLetter(game, 'A')
    expect(game.entries[at(1, 1)]).toBe('A')
  })

  it('steps one square forward when the answer is already full', () => {
    let game = type(fresh(), 'ARC')
    game = clickSquare(game, at(1, 1))
    game = typeLetter(game, 'A')
    expect(game.selected).toBe(at(1, 2))
  })

  it('stays on the last square of a full answer and never leaves it', () => {
    let game = type(fresh(), 'ARC')
    expect(game.selected).toBe(at(1, 3))
    game = typeLetter(game, 'C')
    expect(game.selected).toBe(at(1, 3))
    expect(game.direction).toBe('across')
  })

  it('ignores anything but a single letter', () => {
    const game = fresh()
    expect(typeLetter(game, '1')).toBe(game)
    expect(typeLetter(game, 'AB')).toBe(game)
    expect(typeLetter(game, 'é')).toBe(game)
  })
})

describe('erasing', () => {
  it('empties a filled square and stays', () => {
    let game = clickSquare(typeLetter(fresh(), 'A'), at(1, 1))
    game = erase(game)
    expect(game.entries[at(1, 1)]).toBe('')
    expect(game.selected).toBe(at(1, 1))
  })

  it('moves back one square and empties it when the square is empty', () => {
    let game = typeLetter(fresh(), 'A')
    expect(game.selected).toBe(at(1, 2))
    game = erase(game)
    expect(game.selected).toBe(at(1, 1))
    expect(game.entries[at(1, 1)]).toBe('')
  })

  it('does nothing on the empty first square of an answer', () => {
    const game = fresh()
    expect(erase(game)).toBe(game)
  })

  it('Delete empties the square without moving', () => {
    let game = type(fresh(), 'AR')
    game = clickSquare(game, at(1, 1))
    game = clear(game)
    expect(game.entries[at(1, 1)]).toBe('')
    expect(game.entries[at(1, 2)]).toBe('R')
    expect(game.selected).toBe(at(1, 1))
    // And on an empty square, does nothing at all.
    expect(clear(game)).toBe(game)
  })
})

describe('solving', () => {
  it('solves the puzzle when the last square is filled correctly', () => {
    let game = filledBut(at(5, 5))
    game = clickSquare(game, at(5, 5))
    expect(statusText(game)).toBe('1 square left to fill.')
    game = typeLetter(game, 'E')
    expect(isSolved(game)).toBe(true)
    expect(statusKind(game)).toBe('solved')
    expect(statusText(game)).toBe('Solved! Every answer is right.')
  })

  it('does not solve a full grid with a wrong letter, nor say where', () => {
    let game = clickSquare(filledBut(at(3, 3)), at(3, 3))
    game = typeLetter(game, 'O')
    expect(isSolved(game)).toBe(false)
    expect(statusKind(game)).toBe('wrong')
    expect(statusText(game)).toBe(
      'The grid is full, but at least one letter is wrong.',
    )
    expect(statusText(game)).not.toMatch(/row|column|across|down/i)
  })

  it('solves once the wrong letter is fixed', () => {
    let game = clickSquare(filledBut(at(3, 3)), at(3, 3))
    game = typeLetter(game, 'O')
    game = clickSquare(game, at(3, 3))
    game = typeLetter(game, 'A')
    expect(isSolved(game)).toBe(true)
  })

  it('does not mark wrong letters while solving', () => {
    const game = type(fresh(), 'ZZZ')
    expect(game.entries.slice(0, 3)).toEqual(['Z', 'Z', 'Z'])
    expect(statusText(game)).toBe('18 squares left to fill.')
    expect(squareLabel(game, at(1, 1))).toBe(
      'Row 1, column 1, 1 Across and 1 Down, Z',
    )
  })

  it('ignores every action once solved', () => {
    const solved = typeLetter(clickSquare(filledBut(at(5, 5)), at(5, 5)), 'E')
    expect(typeLetter(solved, 'A')).toBe(solved)
    expect(erase(solved)).toBe(solved)
    expect(clear(solved)).toBe(solved)
    expect(clickSquare(solved, at(1, 1))).toBe(solved)
    expect(toggleDirection(solved)).toBe(solved)
    expect(arrow(solved, 'left')).toBe(solved)
    expect(stepClue(solved, 1)).toBe(solved)
    expect(selectAnswer(solved, 0)).toBe(solved)
  })
})

describe('status line', () => {
  it('counts down and back up on every letter typed or erased', () => {
    let game = fresh()
    expect(statusText(game)).toBe('21 squares left to fill.')
    game = typeLetter(game, 'A')
    expect(statusText(game)).toBe('20 squares left to fill.')
    game = erase(game)
    expect(statusText(game)).toBe('21 squares left to fill.')
    expect(erase(game)).toBe(game)
  })

  it('words the full-but-wrong message unlike the count and the solve', () => {
    const wrong = typeLetter(clickSquare(filledBut(at(5, 5)), at(5, 5)), 'X')
    const counting = statusText(fresh())
    const solved = statusText(
      typeLetter(clickSquare(filledBut(at(5, 5)), at(5, 5)), 'E'),
    )
    const text = statusText(wrong)
    expect(text).not.toBe(counting)
    expect(text).not.toBe(solved)
    expect(text).not.toMatch(/left|solved/i)
  })

  it('reports an answer filled whether or not it is right', () => {
    const game = type(fresh(), 'XYZ')
    expect(isAnswerFilled(game, PUZZLE.answers[answerIndex(1, 'across')])).toBe(
      true,
    )
    expect(isAnswerFilled(game, PUZZLE.answers[answerIndex(1, 'down')])).toBe(
      false,
    )
  })
})

describe('square labels', () => {
  it('give row, column, clue numbers, and the letter or "empty"', () => {
    const game = fresh()
    expect(squareLabel(game, at(1, 1))).toBe(
      'Row 1, column 1, 1 Across and 1 Down, empty',
    )
    expect(squareLabel(game, at(2, 4))).toBe('Row 2, column 4, 5 Down, empty')
    expect(squareLabel(game, at(3, 3))).toBe('Row 3, column 3, empty')
    expect(squareLabel(clickSquare(game, at(2, 2)), at(2, 2))).toBe(
      'Row 2, column 2, empty',
    )
    expect(squareLabel(typeLetter(game, 'a'), at(1, 1))).toBe(
      'Row 1, column 1, 1 Across and 1 Down, A',
    )
  })
})

describe('keys', () => {
  it('maps letters in either case, and the listed controls', () => {
    expect(actionForKey('q')).toEqual({ kind: 'letter', letter: 'q' })
    expect(actionForKey('Q')).toEqual({ kind: 'letter', letter: 'Q' })
    expect(actionForKey('Backspace')).toEqual({ kind: 'erase' })
    expect(actionForKey('Delete')).toEqual({ kind: 'delete' })
    expect(actionForKey('ArrowLeft')).toEqual({ kind: 'arrow', arrow: 'left' })
    expect(actionForKey(' ')).toEqual({ kind: 'toggle' })
    expect(actionForKey('Enter')).toEqual({ kind: 'clue', step: 1 })
    expect(actionForKey('Enter', true)).toEqual({ kind: 'clue', step: -1 })
  })

  it('leaves Tab and every other key alone', () => {
    for (const key of ['Tab', 'Escape', '1', '.', 'F1', 'Shift', 'Home']) {
      expect(actionForKey(key)).toBeNull()
    }
  })

  it('applies an action the same as calling the rule directly', () => {
    const game = fresh()
    expect(apply(game, { kind: 'letter', letter: 'a' })).toEqual(
      typeLetter(game, 'a'),
    )
    expect(apply(game, { kind: 'toggle' })).toEqual(toggleDirection(game))
    expect(apply(game, { kind: 'clue', step: 1 })).toEqual(stepClue(game, 1))
    expect(apply(game, { kind: 'arrow', arrow: 'down' })).toEqual(
      arrow(game, 'down'),
    )
  })
})

describe('every puzzle in the library', () => {
  it.each(PUZZLES.map((spec) => [spec.id, spec] as const))(
    '%s can be solved by typing each Across answer in turn',
    (_id, spec) => {
      const puzzle = analyse(spec)
      let game = newGame(puzzle)
      for (let i = 0; i < puzzle.answers.length; i++) {
        const answer = puzzle.answers[i]
        if (answer.direction !== 'across') continue
        game = selectAnswer(game, i)
        game = { ...game, selected: answer.cells[0] }
        game = type(game, answer.word)
      }
      expect(isSolved(game)).toBe(true)
    },
  )
})
