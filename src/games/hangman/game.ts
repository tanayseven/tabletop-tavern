import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { WORD_LIST } from './words'

export type { Difficulty, Rng } from '../shared/difficulty'

/** The drawing has six parts; the sixth wrong guess completes it. */
export const MAX_MISSES = 6
export const MIN_LENGTH = 3
export const MAX_LENGTH = 12

/** The uncommon letters that make a short word Hard rather than Medium. */
export const UNCOMMON = 'JKQVWXYZ'
export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/** The order the drawing's parts appear in, one per wrong guess. */
export const PARTS = [
  'head',
  'body',
  'left arm',
  'right arm',
  'left leg',
  'right leg',
] as const

export const CATEGORIES: readonly string[] = Object.keys(WORD_LIST)

/**
 * Every word in the list, in capitals, with its category. A word listed under
 * two categories keeps the first.
 */
export const DICTIONARY: ReadonlyMap<string, string> = (() => {
  const words = new Map<string, string>()
  for (const category of CATEGORIES) {
    for (const raw of WORD_LIST[category].split(/\s+/)) {
      const word = raw.toUpperCase()
      if (word && !words.has(word)) words.set(word, category)
    }
  }
  return words
})()

// --- Difficulty ---------------------------------------------------------

/**
 * Sorts a word into exactly one level. Counter to instinct, short words are the
 * hard ones: each right guess gives away less.
 */
export function levelOf(word: string): Difficulty {
  if (word.length >= 8) return 'very-easy'
  if (word.length >= 6) return 'easy'
  return [...word].some((l) => UNCOMMON.includes(l)) ? 'hard' : 'medium'
}

// The levels describe the computer's choice of word, not how well anything
// plays: there is no computer guesser in this version.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Long words, 8 to 12 letters.',
  },
  { id: 'easy', label: 'Easy', blurb: 'Words of 6 or 7 letters.' },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Short words with only common letters.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Short words with an uncommon letter. Fair, but tough.',
  },
]

/** Every word in the dictionary at `level`, in list order. */
export function wordsAt(level: Difficulty): string[] {
  return [...DICTIONARY.keys()].filter((w) => levelOf(w) === level)
}

// --- Word checks (two-player word entry) --------------------------------

export type WordCheck =
  { ok: true; word: string } | { ok: false; error: string }

/**
 * Checks a setter's word. Case and surrounding spaces don't matter; anything
 * else that isn't A to Z, a length outside 3 to 12, or a word missing from the
 * list is refused with a message the entry screen shows as is.
 */
export function checkWord(
  raw: string,
  dictionary: ReadonlyMap<string, string> = DICTIONARY,
): WordCheck {
  const word = raw.trim().toUpperCase()
  if (word === '') return { ok: false, error: 'Type a word first.' }
  if (!/^[A-Z]+$/.test(word)) {
    return {
      ok: false,
      error: 'Letters only, A to Z: no spaces, digits, hyphens or other marks.',
    }
  }
  if (word.length < MIN_LENGTH || word.length > MAX_LENGTH) {
    return { ok: false, error: `Use ${MIN_LENGTH} to ${MAX_LENGTH} letters.` }
  }
  if (!dictionary.has(word)) {
    return { ok: false, error: `${word} isn't in the word list. Try another.` }
  }
  return { ok: true, word }
}

// --- The round ------------------------------------------------------------

/**
 * One word being guessed. The word is fixed the moment the round starts;
 * only `guessed` ever grows, in the order the letters were tried.
 */
export interface Round {
  readonly word: string
  /** `null` is "No category", which only a two-player setter can pick. */
  readonly category: string | null
  readonly guessed: readonly string[]
}

export type Outcome = 'won' | 'lost'

export function newRound(word: string, category: string | null): Round {
  return { word: word.toUpperCase(), category, guessed: [] }
}

/** A single key as a guessable letter, or `null` if it isn't one. */
export function toLetter(key: string): string | null {
  const letter = key.toUpperCase()
  return /^[A-Z]$/.test(letter) ? letter : null
}

/** The wrong guesses so far, in the order they were made. */
export function misses(round: Round): string[] {
  return round.guessed.filter((l) => !round.word.includes(l))
}

export function wrongGuessesLeft(round: Round): number {
  return Math.max(0, MAX_MISSES - misses(round).length)
}

export function isSolved(round: Round): boolean {
  return [...round.word].every((l) => round.guessed.includes(l))
}

/**
 * `null` while the round is in play. A right guess never adds a miss, so a
 * round can't reach both states at once; solved is checked first regardless.
 */
export function outcome(round: Round): Outcome | null {
  if (isSolved(round)) return 'won'
  if (misses(round).length >= MAX_MISSES) return 'lost'
  return null
}

/**
 * Guesses one key. Returns the same round, untouched, for anything that isn't
 * a fresh letter mid-round: a non-letter, a used letter, or any key after the
 * round has ended. That identity is how callers tell "nothing happened".
 */
export function guess(round: Round, key: string): Round {
  const letter = toLetter(key)
  if (letter === null) return round
  if (outcome(round) !== null || round.guessed.includes(letter)) return round
  return { ...round, guessed: [...round.guessed, letter] }
}

export type KeyState = 'unused' | 'right' | 'wrong'

export function keyState(round: Round, letter: string): KeyState {
  if (!round.guessed.includes(letter)) return 'unused'
  return round.word.includes(letter) ? 'right' : 'wrong'
}

/**
 * What one slot of the word shows: a blank, a found letter, or -- only after a
 * loss -- a letter the guesser never found.
 */
export type Slot =
  | { kind: 'blank' }
  | { kind: 'found'; letter: string }
  | { kind: 'missed'; letter: string }

export function slots(round: Round): Slot[] {
  const lost = outcome(round) === 'lost'
  return [...round.word].map((letter) => {
    if (round.guessed.includes(letter)) return { kind: 'found', letter }
    if (lost) return { kind: 'missed', letter }
    return { kind: 'blank' }
  })
}

/** The word read letter by letter, with unfilled blanks named as blanks. */
export function spokenWord(round: Round): string {
  const parts = slots(round).map((slot) =>
    slot.kind === 'blank'
      ? 'blank'
      : slot.kind === 'missed'
        ? `${slot.letter}, missed`
        : slot.letter,
  )
  return `Word, ${round.word.length} letters: ${parts.join(', ')}`
}

// --- Dealing ----------------------------------------------------------------

export interface Entry {
  readonly word: string
  readonly category: string
}

/**
 * Deals the next word at `level`. The bag holds the words not yet dealt this
 * pass; when it is empty it is refilled with every word at the level in a
 * fresh shuffle, so no word comes round again until all of them have.
 */
export function deal(
  bag: readonly string[],
  level: Difficulty,
  rng: Rng,
  dictionary: ReadonlyMap<string, string> = DICTIONARY,
): { entry: Entry; bag: string[] } {
  let next = [...bag]
  if (next.length === 0) {
    next = [...dictionary.keys()].filter((w) => levelOf(w) === level)
    shuffle(next, rng)
  }
  const word = next.pop()
  if (word === undefined) throw new Error(`No words at level ${level}`)
  return { entry: { word, category: dictionary.get(word) ?? '' }, bag: next }
}

/** Fisher-Yates, in place. */
function shuffle<T>(items: T[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
}

// --- Seats and scoring --------------------------------------------------------

/** Player 1 is the one who called the coin. */
export type Seat = 'p1' | 'p2'

export const SEAT_NAMES: Record<Seat, string> = {
  p1: 'Player 1',
  p2: 'Player 2',
}

export function otherSeat(seat: Seat): Seat {
  return seat === 'p1' ? 'p2' : 'p1'
}

/** The visit's tally. Solo uses `played`/`solved`; two players use the seats. */
export interface Tally {
  readonly played: number
  readonly solved: number
  readonly p1: number
  readonly p2: number
}

export const EMPTY_TALLY: Tally = { played: 0, solved: 0, p1: 0, p2: 0 }

/**
 * Scores a finished round. With no setter it is a solo round; otherwise the
 * point goes to the guesser if they solved it and to the setter if not.
 */
export function score(
  tally: Tally,
  result: Outcome,
  setter: Seat | null,
): Tally {
  if (setter === null) {
    return {
      ...tally,
      played: tally.played + 1,
      solved: tally.solved + (result === 'won' ? 1 : 0),
    }
  }
  const winner = result === 'won' ? otherSeat(setter) : setter
  return { ...tally, [winner]: tally[winner] + 1 }
}

export function tallyText(tally: Tally, solo: boolean): string {
  return solo
    ? `Solved ${tally.solved} of ${tally.played}`
    : `Player 1: ${tally.p1} · Player 2: ${tally.p2}`
}

/**
 * The status line. `setter` is `null` in a solo round, where the player is
 * addressed as "you".
 */
export function statusText(round: Round, setter: Seat | null): string {
  const guesser = setter === null ? null : SEAT_NAMES[otherSeat(setter)]
  const result = outcome(round)
  if (result === 'won') {
    return guesser
      ? `${guesser} solved it! The word was ${round.word}. Point to ${guesser}.`
      : `You solved it! The word was ${round.word}.`
  }
  if (result === 'lost') {
    return guesser && setter
      ? `${guesser} is out of guesses. The word was ${round.word}. Point to ${SEAT_NAMES[setter]}.`
      : `Out of guesses. The word was ${round.word}.`
  }
  const left = wrongGuessesLeft(round)
  const tail = `${left} wrong ${left === 1 ? 'guess' : 'guesses'} left`
  return guesser
    ? `${guesser}, guess a letter — ${tail}.`
    : `Guess a letter — ${tail}.`
}
