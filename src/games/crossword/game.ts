import {
  answerIndexAt,
  columnOf,
  isWhite,
  rowOf,
  type Answer,
  type Direction,
  type Puzzle,
} from './grid'

/**
 * A puzzle in play: the player's letters and where they are typing. Every
 * function here returns a new game, or the *same* game when the action does
 * nothing -- which includes every action once the puzzle is solved, so the
 * screen never needs its own "is it over?" guard.
 */
export interface Game {
  puzzle: Puzzle
  /** The player's letter in each square; `''` for empty and for black. */
  entries: readonly string[]
  /** The selected square. Always a white one. */
  selected: number
  direction: Direction
}

/** One thing the player can do, from either keyboard or a click. */
export type Action =
  | { kind: 'letter'; letter: string }
  | { kind: 'erase' }
  | { kind: 'delete' }
  | { kind: 'arrow'; arrow: Arrow }
  | { kind: 'toggle' }
  | { kind: 'clue'; step: 1 | -1 }

export type Arrow = 'up' | 'down' | 'left' | 'right'

/**
 * A fresh game: every square empty, and the first square of the
 * lowest-numbered Across answer selected, ready to type.
 */
export function newGame(puzzle: Puzzle): Game {
  const first =
    puzzle.answers.find((answer) => answer.direction === 'across') ??
    puzzle.answers[0]
  return {
    puzzle,
    entries: puzzle.solution.map(() => ''),
    selected: first.cells[0],
    direction: first.direction,
  }
}

// --- Questions -------------------------------------------------------------

/** The index into `answers` of the answer being typed into. */
export function currentIndex(game: Game): number {
  return answerIndexAt(game.puzzle, game.selected, game.direction)
}

export function currentAnswer(game: Game): Answer {
  return game.puzzle.answers[currentIndex(game)]
}

export function emptyCount(game: Game): number {
  return game.entries.filter(
    (letter, cell) => isWhite(game.puzzle, cell) && letter === '',
  ).length
}

export function isFull(game: Game): boolean {
  return emptyCount(game) === 0
}

/** Only ever true on a full grid: letters are not checked before that. */
export function isSolved(game: Game): boolean {
  return game.puzzle.solution.every(
    (letter, cell) => letter === null || game.entries[cell] === letter,
  )
}

/** Every square filled -- filled, not necessarily right. */
export function isAnswerFilled(game: Game, answer: Answer): boolean {
  return answer.cells.every((cell) => game.entries[cell] !== '')
}

export type StatusKind = 'filling' | 'wrong' | 'solved'

export function statusKind(game: Game): StatusKind {
  if (isSolved(game)) return 'solved'
  return isFull(game) ? 'wrong' : 'filling'
}

/** The status line. The full-but-wrong message never says where. */
export function statusText(game: Game): string {
  switch (statusKind(game)) {
    case 'solved':
      return 'Solved! Every answer is right.'
    case 'wrong':
      return 'The grid is full, but at least one letter is wrong.'
    case 'filling': {
      const left = emptyCount(game)
      return `${left} square${left === 1 ? '' : 's'} left to fill.`
    }
  }
}

export function directionLabel(direction: Direction): string {
  return direction === 'across' ? 'Across' : 'Down'
}

/** "1 Across", for clue bars and labels. */
export function answerName(answer: Answer): string {
  return `${answer.number} ${directionLabel(answer.direction)}`
}

/**
 * A square's accessible name: where it is, the answers that start in it, and
 * its letter or "empty". A wrong letter reads exactly like a right one.
 */
export function squareLabel(game: Game, cell: number): string {
  const { puzzle } = game
  const parts = [
    `Row ${rowOf(puzzle, cell) + 1}, column ${columnOf(puzzle, cell) + 1}`,
  ]
  const starts = (['across', 'down'] as const)
    .map((direction) => puzzle.answers[answerIndexAt(puzzle, cell, direction)])
    .filter((answer) => answer && answer.cells[0] === cell)
    .map(answerName)
  if (starts.length > 0) parts.push(starts.join(' and '))
  parts.push(game.entries[cell] || 'empty')
  return parts.join(', ')
}

// --- Selecting -------------------------------------------------------------

function other(direction: Direction): Direction {
  return direction === 'across' ? 'down' : 'across'
}

export function toggleDirection(game: Game): Game {
  if (isSolved(game)) return game
  return { ...game, direction: other(game.direction) }
}

/**
 * A click on a square: selects it and keeps the direction, or switches the
 * direction if it was already selected. Black squares ignore clicks.
 */
export function clickSquare(game: Game, cell: number): Game {
  if (isSolved(game) || !isWhite(game.puzzle, cell)) return game
  if (cell === game.selected) return toggleDirection(game)
  return { ...game, selected: cell }
}

/** Selects an answer: its direction, and its first empty square or its first. */
export function selectAnswer(game: Game, index: number): Game {
  if (isSolved(game)) return game
  const answer = game.puzzle.answers[index]
  if (!answer) return game
  const empty = answer.cells.find((cell) => game.entries[cell] === '')
  return {
    ...game,
    selected: empty ?? answer.cells[0],
    direction: answer.direction,
  }
}

/**
 * The next (`1`) or previous (`-1`) clue: through Across in number order, then
 * Down, then round to the first Across again.
 */
export function stepClue(game: Game, step: 1 | -1): Game {
  const count = game.puzzle.answers.length
  return selectAnswer(game, (currentIndex(game) + step + count) % count)
}

const ARROWS: Readonly<Record<Arrow, [number, number]>> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
}

/**
 * Moves to the next white square that way, jumping black squares; nothing at
 * the edge. An arrow across the current direction only switches direction.
 */
export function arrow(game: Game, way: Arrow): Game {
  if (isSolved(game)) return game
  const axis: Direction = way === 'left' || way === 'right' ? 'across' : 'down'
  if (axis !== game.direction) return { ...game, direction: axis }

  const { puzzle } = game
  const [dr, dc] = ARROWS[way]
  let r = rowOf(puzzle, game.selected) + dr
  let c = columnOf(puzzle, game.selected) + dc
  while (r >= 0 && c >= 0 && r < puzzle.size && c < puzzle.size) {
    const cell = r * puzzle.size + c
    if (isWhite(puzzle, cell)) return { ...game, selected: cell }
    r += dr
    c += dc
  }
  return game
}

// --- Entering --------------------------------------------------------------

function withEntry(game: Game, cell: number, letter: string): string[] {
  const entries = [...game.entries]
  entries[cell] = letter
  return entries
}

/**
 * Puts `letter` in the selected square as a capital, then moves to the next
 * empty square of the current answer -- forward first, then from its start.
 * With none left it steps one square forward, or stays on the last square.
 * Typing never leaves the current answer.
 */
export function typeLetter(game: Game, letter: string): Game {
  if (isSolved(game) || !/^[a-z]$/i.test(letter)) return game
  const entries = withEntry(game, game.selected, letter.toUpperCase())
  const { cells } = currentAnswer(game)
  const at = cells.indexOf(game.selected)

  const order = [...cells.slice(at + 1), ...cells.slice(0, at)]
  const empty = order.find((cell) => entries[cell] === '')
  const selected = empty ?? cells[Math.min(at + 1, cells.length - 1)]
  return { ...game, entries, selected }
}

/**
 * Backspace: empties the selected square and stays; if it was already empty,
 * steps back one square in the answer and empties that one instead. Nothing
 * happens on an empty first square -- it never jumps to another answer.
 */
export function erase(game: Game): Game {
  if (isSolved(game)) return game
  if (game.entries[game.selected] !== '') {
    return { ...game, entries: withEntry(game, game.selected, '') }
  }
  const { cells } = currentAnswer(game)
  const at = cells.indexOf(game.selected)
  if (at <= 0) return game
  const previous = cells[at - 1]
  return {
    ...game,
    entries: withEntry(game, previous, ''),
    selected: previous,
  }
}

/** Delete: empties the selected square and never moves. */
export function clear(game: Game): Game {
  if (isSolved(game) || game.entries[game.selected] === '') return game
  return { ...game, entries: withEntry(game, game.selected, '') }
}

export function apply(game: Game, action: Action): Game {
  switch (action.kind) {
    case 'letter':
      return typeLetter(game, action.letter)
    case 'erase':
      return erase(game)
    case 'delete':
      return clear(game)
    case 'arrow':
      return arrow(game, action.arrow)
    case 'toggle':
      return toggleDirection(game)
    case 'clue':
      return stepClue(game, action.step)
  }
}

/**
 * What a real key does, or `null` for any key the game leaves alone --
 * including Tab, which keeps its usual job of moving between controls.
 */
export function actionForKey(key: string, shift = false): Action | null {
  if (/^[a-z]$/i.test(key)) return { kind: 'letter', letter: key }
  switch (key) {
    case 'Backspace':
      return { kind: 'erase' }
    case 'Delete':
      return { kind: 'delete' }
    case 'ArrowUp':
      return { kind: 'arrow', arrow: 'up' }
    case 'ArrowDown':
      return { kind: 'arrow', arrow: 'down' }
    case 'ArrowLeft':
      return { kind: 'arrow', arrow: 'left' }
    case 'ArrowRight':
      return { kind: 'arrow', arrow: 'right' }
    case ' ':
      return { kind: 'toggle' }
    case 'Enter':
      return { kind: 'clue', step: shift ? -1 : 1 }
    default:
      return null
  }
}
