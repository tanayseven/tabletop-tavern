import {
  pick,
  type Difficulty,
  type DifficultyOption,
  type Rng,
} from '../shared/difficulty'
import { BLOCKED, THEME_NAMES, THEMES, type Theme } from './words'

export type { Rng } from '../shared/difficulty'

/**
 * The grid, its hidden words, and puzzle generation -- everything about a Word
 * Search that is true before the player touches it. What the player does to a
 * puzzle (selections, found words, the status line) is in `game.ts`.
 *
 * Cells are numbered across each row from the top left, 0 to size² - 1.
 */

/** Three levels, not four: nothing simpler than Easy is still a search. */
export type PuzzleDifficulty = Exclude<Difficulty, 'very-easy'>

/**
 * The eight ways a word can read, by compass point: E is left to right, N is
 * bottom to top, SE is diagonally down and right, and so on.
 */
export type Direction = 'E' | 'S' | 'SE' | 'NE' | 'W' | 'N' | 'NW' | 'SW'

export const ALL_DIRECTIONS: readonly Direction[] = [
  'E',
  'S',
  'SE',
  'NE',
  'W',
  'N',
  'NW',
  'SW',
]

/** Row and column step for each direction. */
const STEP: Record<Direction, readonly [number, number]> = {
  E: [0, 1],
  S: [1, 0],
  SE: [1, 1],
  NE: [-1, 1],
  W: [0, -1],
  N: [-1, 0],
  NW: [-1, -1],
  SW: [1, -1],
}

/**
 * The line a direction runs along, ignoring which way. Two words that share a
 * cell on the same axis would be lying on top of each other, which the rules
 * forbid; crossing on different axes is fine.
 */
const AXIS: Record<Direction, 'across' | 'down' | 'diagonal' | 'anti'> = {
  E: 'across',
  W: 'across',
  S: 'down',
  N: 'down',
  SE: 'diagonal',
  NW: 'diagonal',
  NE: 'anti',
  SW: 'anti',
}

export interface PuzzleDifficultyOption extends DifficultyOption {
  id: PuzzleDifficulty
  /** Letters along each side. */
  size: number
  /** Words hidden. */
  count: number
  /** Shortest and longest word allowed. */
  minLength: number
  maxLength: number
  directions: readonly Direction[]
  /** Filler drawn from the hidden words' own letters rather than A to Z. */
  ownLetterFill: boolean
}

export const DIFFICULTIES: readonly PuzzleDifficultyOption[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: '8 by 8, 6 words -- across or down only',
    size: 8,
    count: 6,
    minLength: 3,
    maxLength: 6,
    directions: ['E', 'S'],
    ownLetterFill: false,
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: '10 by 10, 8 words -- across, down and diagonally',
    size: 10,
    count: 8,
    minLength: 4,
    maxLength: 8,
    directions: ['E', 'S', 'SE', 'NE'],
    ownLetterFill: false,
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: '11 by 11, 10 words -- any direction, even backwards',
    size: 11,
    count: 10,
    minLength: 4,
    maxLength: 9,
    directions: ALL_DIRECTIONS,
    ownLetterFill: true,
  },
]

export function optionFor(
  difficulty: PuzzleDifficulty,
): PuzzleDifficultyOption {
  return DIFFICULTIES.find((d) => d.id === difficulty) ?? DIFFICULTIES[0]
}

/** What the theme screen offers: a named theme, or one picked at random. */
export type ThemeChoice = Theme | 'surprise'

export interface Placement {
  word: string
  /** The word's cells, first letter first. */
  cells: readonly number[]
  direction: Direction
}

export interface Puzzle {
  readonly difficulty: PuzzleDifficulty
  readonly size: number
  readonly theme: Theme
  /** One capital letter per cell. */
  readonly letters: readonly string[]
  /** Alphabetical, so the list's order gives nothing away. */
  readonly placements: readonly Placement[]
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function reversed(word: string): string {
  return [...word].reverse().join('')
}

export function isPalindrome(word: string): boolean {
  return word === reversed(word)
}

/** True if either word sits inside the other, forwards or backwards. */
export function related(a: string, b: string): boolean {
  return (
    a.includes(b) ||
    b.includes(a) ||
    reversed(a).includes(b) ||
    reversed(b).includes(a)
  )
}

/**
 * The `length` cells from (row, column) in `direction`, or `null` if the line
 * runs off the grid.
 */
export function lineCells(
  size: number,
  row: number,
  column: number,
  direction: Direction,
  length: number,
): number[] | null {
  const [dr, dc] = STEP[direction]
  const cells: number[] = []
  for (let i = 0; i < length; i++) {
    const r = row + dr * i
    const c = column + dc * i
    if (r < 0 || r >= size || c < 0 || c >= size) return null
    cells.push(r * size + c)
  }
  return cells
}

/**
 * Cells from `a` to `b` inclusive, or `null` unless the two lie on one row,
 * one column, or an exact diagonal. A single cell is not a line.
 */
export function segment(size: number, a: number, b: number): number[] | null {
  if (a === b) return null
  const r1 = Math.floor(a / size)
  const c1 = a % size
  const dr = Math.floor(b / size) - r1
  const dc = (b % size) - c1
  if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return null
  const steps = Math.max(Math.abs(dr), Math.abs(dc))
  return Array.from(
    { length: steps + 1 },
    (_, i) => (r1 + Math.sign(dr) * i) * size + c1 + Math.sign(dc) * i,
  )
}

/** Every place `word` can be read in the grid, in any of the eight directions. */
export function occurrences(
  letters: readonly string[],
  size: number,
  word: string,
): number[][] {
  const found: number[][] = []
  letters.forEach((letter, cell) => {
    if (letter !== word[0]) return
    for (const direction of ALL_DIRECTIONS) {
      // A one-letter word would be counted once per direction.
      if (word.length === 1 && direction !== 'E') continue
      const cells = lineCells(
        size,
        Math.floor(cell / size),
        cell % size,
        direction,
        word.length,
      )
      if (cells && cells.every((k, i) => letters[k] === word[i])) {
        found.push(cells)
      }
    }
  })
  return found
}

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * The words a theme can offer at a difficulty: the right lengths, and never a
 * palindrome, which could be read from either end.
 */
export function candidates(
  theme: Theme,
  difficulty: PuzzleDifficulty,
): string[] {
  const { minLength, maxLength } = optionFor(difficulty)
  return THEMES[theme].filter(
    (w) => w.length >= minLength && w.length <= maxLength && !isPalindrome(w),
  )
}

/**
 * A random selection of the difficulty's word count, none inside another
 * forwards or backwards, or `null` if the theme can't supply enough.
 */
export function chooseWords(
  theme: Theme,
  difficulty: PuzzleDifficulty,
  rng: Rng,
): string[] | null {
  const { count } = optionFor(difficulty)
  const picked: string[] = []
  for (const word of shuffled(candidates(theme, difficulty), rng)) {
    if (picked.length === count) break
    if (picked.every((p) => !related(p, word))) picked.push(word)
  }
  return picked.length === count ? picked : null
}

/** Attempts at each stage, so a run of bad luck can never hang the screen. */
const WORD_LIST_ATTEMPTS = 60
const SPOTS_PER_WORD = 300
const FILLS_PER_LAYOUT = 20

/**
 * Lays `word` into the half-built grid at a random spot, or returns `null`
 * after a bounded number of tries. Mutates `grid` and `axes` on success.
 */
function placeWord(
  grid: string[],
  axes: string[][],
  size: number,
  word: string,
  directions: readonly Direction[],
  rng: Rng,
): Placement | null {
  for (let t = 0; t < SPOTS_PER_WORD; t++) {
    const direction = pick(directions, rng)
    const cells = lineCells(
      size,
      Math.floor(rng() * size),
      Math.floor(rng() * size),
      direction,
      word.length,
    )
    if (!cells) continue
    const fits = cells.every(
      (k, i) =>
        grid[k] === '' ||
        (grid[k] === word[i] && !axes[k].includes(AXIS[direction])),
    )
    if (!fits) continue
    cells.forEach((k, i) => {
      grid[k] = word[i]
      axes[k].push(AXIS[direction])
    })
    return { word, cells, direction }
  }
  return null
}

/**
 * True if the filled grid is fair: every listed word reads exactly once, and
 * no blocked word appears anywhere except wholly inside a listed word.
 */
export function isFair(
  letters: readonly string[],
  size: number,
  placements: readonly Placement[],
): boolean {
  for (const { word } of placements) {
    if (occurrences(letters, size, word).length !== 1) return false
  }
  for (const bad of BLOCKED) {
    for (const cells of occurrences(letters, size, bad)) {
      const inside = placements.some((p) =>
        cells.every((k) => p.cells.includes(k)),
      )
      if (!inside) return false
    }
  }
  return true
}

/**
 * A fresh puzzle: a theme (picked by `rng` for "Surprise me"), a selection of
 * its words, each laid in a random allowed direction, and filler letters. A
 * layout whose filler spells a second copy of a word, or a blocked word, is
 * filled again, and a layout that cannot be filled fairly is started again.
 *
 * Every stage is bounded. Across thousands of seeds in the tests it never
 * runs out, but if it ever did it would throw rather than spin.
 */
export function generate(
  difficulty: PuzzleDifficulty,
  choice: ThemeChoice,
  rng: Rng = Math.random,
): Puzzle {
  const option = optionFor(difficulty)
  const { size, directions } = option
  const theme = choice === 'surprise' ? pick(THEME_NAMES, rng) : choice

  for (let attempt = 0; attempt < WORD_LIST_ATTEMPTS; attempt++) {
    const words = chooseWords(theme, difficulty, rng)
    if (!words) break

    const grid: string[] = Array<string>(size * size).fill('')
    const axes: string[][] = grid.map(() => [])
    const placements: Placement[] = []
    // Longest first: they have the fewest spots that fit.
    for (const word of [...words].sort((a, b) => b.length - a.length)) {
      const placed = placeWord(grid, axes, size, word, directions, rng)
      if (!placed) break
      placements.push(placed)
    }
    if (placements.length !== words.length) continue

    placements.sort((a, b) => (a.word < b.word ? -1 : 1))
    const fill = option.ownLetterFill ? words.join('') : ALPHABET
    for (let f = 0; f < FILLS_PER_LAYOUT; f++) {
      const letters = grid.map(
        (ch) => ch || fill[Math.floor(rng() * fill.length)],
      )
      if (isFair(letters, size, placements)) {
        return { difficulty, size, theme, letters, placements }
      }
    }
  }
  throw new Error(`Could not make a ${difficulty} puzzle for "${theme}"`)
}

/**
 * Reads a puzzle from rows of letters and the words hidden in them, each of
 * which must appear exactly once. Tests use it to set up exact positions.
 */
export function parsePuzzle(
  rows: readonly string[],
  words: readonly string[],
  difficulty: PuzzleDifficulty = 'easy',
  theme: Theme = 'In the kitchen',
): Puzzle {
  const size = rows.length
  const letters = rows.flatMap((row) => [...row])
  if (letters.length !== size * size) throw new Error('Puzzle is not square')
  const placements = words.map((word): Placement => {
    const found = occurrences(letters, size, word)
    if (found.length !== 1) {
      throw new Error(`${word} appears ${found.length} times`)
    }
    const cells = found[0]
    return { word, cells, direction: directionOf(size, cells) }
  })
  placements.sort((a, b) => (a.word < b.word ? -1 : 1))
  return { difficulty, size, theme, letters, placements }
}

/** The direction a run of cells reads in, first cell to last. */
export function directionOf(size: number, cells: readonly number[]): Direction {
  const a = cells[0]
  const b = cells[cells.length - 1]
  const dr = Math.sign(Math.floor(b / size) - Math.floor(a / size))
  const dc = Math.sign((b % size) - (a % size))
  const match = ALL_DIRECTIONS.find(
    (d) => STEP[d][0] === dr && STEP[d][1] === dc,
  )
  if (!match) throw new Error('Cells are not a line')
  return match
}

/**
 * A small seeded generator, so a puzzle number always makes the same puzzle.
 * The tests use it to replay a puzzle; the game itself uses `Math.random`.
 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
