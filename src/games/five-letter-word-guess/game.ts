import { pick, type Rng } from '../shared/difficulty'
import { ANSWERS, isGuessWord } from './words'

/**
 * The rules of Five-Letter Word Guess: one hidden word, six guesses, and every
 * letter of every guess marked against the answer.
 *
 * A solo puzzle, so none of the shared setup flow applies -- there is nobody to
 * toss against and no side to choose. The one shared piece this game does use
 * is the `Rng` type, which keeps the choice of answer testable.
 *
 * Words are held in lower case throughout; only the text shown to the player
 * is upper case.
 */

export type { Rng } from '../shared/difficulty'

export const WORD_LENGTH = 5
export const MAX_GUESSES = 6

/** How one letter of an accepted guess compares with the answer. */
export type Mark = 'right' | 'elsewhere' | 'absent'

/**
 * The two rule options. Here difficulty describes the rules, not an opponent,
 * so this game has its own short list rather than the shared four levels.
 */
export type Rules = 'standard' | 'strict'

export interface RulesOption {
  readonly id: Rules
  readonly label: string
  readonly blurb: string
}

export const RULES: readonly RulesOption[] = [
  {
    id: 'standard',
    label: 'Standard',
    blurb: 'Any word on the list may be played at any time.',
  },
  {
    id: 'strict',
    label: 'Strict',
    blurb: 'Every guess must keep the letters already found.',
  },
]

export interface Guess {
  readonly word: string
  readonly marks: readonly Mark[]
}

export interface Game {
  readonly answer: string
  readonly rules: Rules
  /** Accepted guesses, oldest first. */
  readonly guesses: readonly Guess[]
  /** The letters typed into the current row, not yet submitted. */
  readonly typed: string
  /** Why the last Enter was refused; cleared by the next keystroke. */
  readonly refusal: string | null
}

export type Status = 'playing' | 'won' | 'lost'

export function newGame(answer: string, rules: Rules): Game {
  return { answer, rules, guesses: [], typed: '', refusal: null }
}

/**
 * A random answer, never `avoid` -- which is how Play Again keeps from
 * repeating the word just played. Only the last answer is avoided, per the
 * design doc's open question.
 */
export function pickAnswer(rng: Rng, avoid: string | null = null): string {
  const choices =
    avoid === null ? ANSWERS : ANSWERS.filter((word) => word !== avoid)
  return pick(choices, rng)
}

/**
 * Marks `guess` against `answer`, letter by letter.
 *
 * Each copy of a letter in the answer can be claimed once. Right-place matches
 * claim theirs first, wherever they sit in the row; then, reading left to
 * right, each remaining letter is marked elsewhere while unclaimed copies of it
 * remain, and absent after that.
 */
export function markGuess(guess: string, answer: string): Mark[] {
  const marks: Mark[] = Array<Mark>(WORD_LENGTH).fill('absent')
  const unclaimed = new Map<string, number>()

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === answer[i]) marks[i] = 'right'
    else unclaimed.set(answer[i], (unclaimed.get(answer[i]) ?? 0) + 1)
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (marks[i] === 'right') continue
    const left = unclaimed.get(guess[i]) ?? 0
    if (left > 0) {
      marks[i] = 'elsewhere'
      unclaimed.set(guess[i], left - 1)
    }
  }
  return marks
}

export function status(game: Game): Status {
  const last = game.guesses.at(-1)
  if (last && last.marks.every((mark) => mark === 'right')) return 'won'
  if (game.guesses.length >= MAX_GUESSES) return 'lost'
  return 'playing'
}

export function isOver(game: Game): boolean {
  return status(game) !== 'playing'
}

/**
 * The letter a physical key types, or `null` for anything that isn't A to Z --
 * digits, spaces and punctuation are ignored.
 */
export function letterForKey(key: string): string | null {
  return /^[a-z]$/i.test(key) ? key.toLowerCase() : null
}

/** Adds a letter to the current row. A sixth letter is ignored. */
export function typeLetter(game: Game, letter: string): Game {
  const l = letterForKey(letter)
  if (l === null || isOver(game) || game.typed.length >= WORD_LENGTH) {
    return game
  }
  return { ...game, typed: game.typed + l, refusal: null }
}

/** Removes the last letter typed. */
export function backspace(game: Game): Game {
  if (isOver(game)) return game
  return { ...game, typed: game.typed.slice(0, -1), refusal: null }
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth']

/**
 * The first finding `word` ignores under Strict rules, or `null` if it keeps
 * them all. Right-place letters must stay put; letters marked right place or
 * elsewhere must appear again, as many times as they were marked. Letters
 * ruled out may still be played -- Strict insists on what was found, it does
 * not forbid anything.
 */
export function strictProblem(
  word: string,
  guesses: readonly Guess[],
): string | null {
  for (const guess of guesses) {
    for (let i = 0; i < WORD_LENGTH; i++) {
      if (guess.marks[i] === 'right' && word[i] !== guess.word[i]) {
        return `the ${ORDINALS[i]} letter must be ${guess.word[i].toUpperCase()}`
      }
    }
  }

  for (const guess of guesses) {
    const needed = new Map<string, number>()
    for (let i = 0; i < WORD_LENGTH; i++) {
      if (guess.marks[i] === 'absent') continue
      needed.set(guess.word[i], (needed.get(guess.word[i]) ?? 0) + 1)
    }
    for (const [letter, count] of needed) {
      const have = [...word].filter((c) => c === letter).length
      if (have < count) {
        const times = count > 1 ? ` ${count} times` : ''
        return `the guess must contain ${letter.toUpperCase()}${times}`
      }
    }
  }
  return null
}

/** The guess the current row would be, counting from 1. */
export function guessNumber(game: Game): number {
  return game.guesses.length + 1
}

/**
 * Submits the current row. A refused row keeps its letters, uses no guess, and
 * records why in `refusal`.
 */
export function submit(game: Game): Game {
  if (isOver(game)) return game
  const word = game.typed
  const still = `Still guess ${guessNumber(game)} of ${MAX_GUESSES}.`

  if (word.length < WORD_LENGTH) {
    return { ...game, refusal: `Not enough letters. ${still}` }
  }
  if (!isGuessWord(word)) {
    return {
      ...game,
      refusal: `${word.toUpperCase()} is not in the word list. ${still}`,
    }
  }
  if (game.rules === 'strict') {
    const problem = strictProblem(word, game.guesses)
    if (problem) {
      return { ...game, refusal: `Strict rules: ${problem}. ${still}` }
    }
  }

  const guess: Guess = { word, marks: markGuess(word, game.answer) }
  return {
    ...game,
    guesses: [...game.guesses, guess],
    typed: '',
    refusal: null,
  }
}

const RANK: Record<Mark, number> = { absent: 1, elsewhere: 2, right: 3 }

/**
 * The best mark each letter has had in any guess so far. Right place beats
 * elsewhere, which beats absent, so a key never moves back down.
 */
export function keyMarks(game: Game): Map<string, Mark> {
  const best = new Map<string, Mark>()
  for (const { word, marks } of game.guesses) {
    for (let i = 0; i < WORD_LENGTH; i++) {
      const current = best.get(word[i])
      if (!current || RANK[marks[i]] > RANK[current]) {
        best.set(word[i], marks[i])
      }
    }
  }
  return best
}

/** Each mark in words, for the status line and every spoken label. */
export const MARK_WORDS: Record<Mark, string> = {
  right: 'right place',
  elsewhere: 'elsewhere',
  absent: 'not in the word',
}

/** Each mark as a symbol, so nothing depends on telling colours apart. */
export const MARK_SYMBOLS: Record<Mark, string> = {
  right: '✓',
  elsewhere: '↔',
  absent: '×',
}

/** One guess read out in words: "TREAT: T not in the word, R ..." */
export function describeGuess(guess: Guess): string {
  const letters = [...guess.word]
    .map((letter, i) => `${letter.toUpperCase()} ${MARK_WORDS[guess.marks[i]]}`)
    .join(', ')
  return `${guess.word.toUpperCase()}: ${letters}.`
}

/**
 * The status line, with the guess count kept apart from the news it sits
 * before or after, so a screen may draw the count as a tile instead. Joined
 * up they are `statusText`.
 */
export interface StatusParts {
  before: string
  note: string
  after: string
}

export function statusParts(game: Game): StatusParts {
  const only = (note: string) => ({ before: '', note, after: '' })
  const state = status(game)
  const n = game.guesses.length
  const answer = game.answer.toUpperCase()
  if (state === 'won') {
    return only(`Solved in ${n} of ${MAX_GUESSES}! The word was ${answer}.`)
  }
  if (state === 'lost') return only(`Out of guesses. The word was ${answer}.`)
  if (game.refusal) return only(game.refusal)
  const next = `Guess ${guessNumber(game)} of ${MAX_GUESSES}.`
  return n === 0
    ? { before: `${next} `, note: 'Type a five-letter word.', after: '' }
    : {
        before: '',
        note: describeGuess(game.guesses[n - 1]),
        after: ` ${next}`,
      }
}

export function statusText(game: Game): string {
  const { before, note, after } = statusParts(game)
  return before + note + after
}

/** One tile's letter and mark, for drawing and for its spoken label. */
export interface Tile {
  readonly letter: string
  /** `null` for a letter still being typed, or an empty tile. */
  readonly mark: Mark | null
}

/** The tile at `row`, `column`: an accepted guess, the typed row, or empty. */
export function tileAt(game: Game, row: number, column: number): Tile {
  const guess = game.guesses[row]
  if (guess) return { letter: guess.word[column], mark: guess.marks[column] }
  if (row === game.guesses.length && !isOver(game)) {
    return { letter: game.typed[column] ?? '', mark: null }
  }
  return { letter: '', mark: null }
}

export function describeTile(game: Game, row: number, column: number): string {
  const { letter, mark } = tileAt(game, row, column)
  const where = `Row ${row + 1}, letter ${column + 1}`
  if (!letter) return `${where}: empty`
  const upper = letter.toUpperCase()
  if (!mark) return `${where}: ${upper}, not yet checked`
  return `${where}: ${upper}, ${MARK_WORDS[mark]}`
}
