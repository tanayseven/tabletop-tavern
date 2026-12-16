import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'

/**
 * Codes, presets and scoring: everything about Code Breaker that would be true
 * of a single guess scored on its own. The game in progress -- the row being
 * entered, the guesses used, winning and losing -- lives in `game.ts`.
 */

export type { Rng } from '../shared/difficulty'

/** Colours are numbered from 1, and every peg shows its number. */
export type Colour = number

/** A secret code, or a submitted guess: one colour per slot. */
export type Code = readonly Colour[]

/**
 * There is no "Very Easy": below Easy the puzzle has nothing left to deduce,
 * per the design doc. The presets describe the code, not an opponent -- the
 * computer only picks the code and scores guesses.
 */
export type PuzzleDifficulty = Extract<Difficulty, 'easy' | 'medium' | 'hard'>

export interface Preset {
  /** Slots in the code, and in every guess. */
  readonly pegs: number
  /** Colours 1 to `colours` are allowed. */
  readonly colours: number
  /** Whether a colour may appear more than once in the *code*. */
  readonly repeats: boolean
  /** Guesses allowed before the game is lost. */
  readonly guesses: number
}

export const PRESETS: Readonly<Record<PuzzleDifficulty, Preset>> = {
  easy: { pegs: 4, colours: 6, repeats: false, guesses: 10 },
  medium: { pegs: 4, colours: 6, repeats: true, guesses: 10 },
  hard: { pegs: 5, colours: 8, repeats: true, guesses: 12 },
}

export const DIFFICULTIES: readonly (DifficultyOption & {
  id: PuzzleDifficulty
})[] = [
  {
    id: 'easy',
    label: 'Easy',
    blurb: '4 pegs, 6 colours, no repeats, 10 guesses.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: '4 pegs, 6 colours, repeats allowed, 10 guesses.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: '5 pegs, 8 colours, repeats allowed, 12 guesses.',
  },
]

/**
 * A secret code, chosen uniformly from every code the preset allows.
 *
 * Without repeats each slot draws from the colours not yet used, which is a
 * uniform choice of ordered arrangement; with repeats each slot is independent.
 * `rng` must return values in [0, 1), like `Math.random`.
 */
export function randomCode(preset: Preset, rng: Rng): Colour[] {
  const pool = Array.from({ length: preset.colours }, (_, i) => i + 1)
  const code: Colour[] = []
  for (let slot = 0; slot < preset.pegs; slot++) {
    const k = Math.floor(rng() * pool.length)
    code.push(pool[k])
    if (!preset.repeats) pool.splice(k, 1)
  }
  return code
}

/** True when `code` is one the preset could have dealt. */
export function isValidCode(preset: Preset, code: Code): boolean {
  if (code.length !== preset.pegs) return false
  if (!code.every((c) => Number.isInteger(c) && c >= 1 && c <= preset.colours))
    return false
  return preset.repeats || new Set(code).size === code.length
}

/** How many codes the preset allows -- 360, 1,296 and 32,768 per the doc. */
export function codeCount(preset: Preset): number {
  if (preset.repeats) return preset.colours ** preset.pegs
  let count = 1
  for (let i = 0; i < preset.pegs; i++) count *= preset.colours - i
  return count
}

export interface Feedback {
  /** Slots holding exactly the code's colour -- traditionally black pegs. */
  readonly right: number
  /** Further pegs of a right colour in the wrong slot -- white pegs. */
  readonly wrong: number
}

/**
 * The standard scoring, repeated colours included. Right place is counted
 * first; then, per colour, the smaller of its count in the guess and in the
 * code, summed over all colours, less the right-place count, is wrong place.
 * So each peg on either side is counted at most once.
 */
export function score(code: Code, guess: Code): Feedback {
  let right = 0
  const inCode = new Map<Colour, number>()
  const inGuess = new Map<Colour, number>()
  for (let i = 0; i < code.length; i++) {
    if (code[i] === guess[i]) right++
    inCode.set(code[i], (inCode.get(code[i]) ?? 0) + 1)
    inGuess.set(guess[i], (inGuess.get(guess[i]) ?? 0) + 1)
  }
  let common = 0
  for (const [colour, n] of inGuess) {
    common += Math.min(n, inCode.get(colour) ?? 0)
  }
  return { right, wrong: common - right }
}

export type Mark = 'right' | 'wrong' | 'none'

/**
 * The feedback as the board draws it: solid marks for right place, then rings
 * for wrong place, then faint dots for the rest. Always in that order, so the
 * layout says nothing about *which* slots the counts refer to.
 */
export function marks(feedback: Feedback, pegs: number): Mark[] {
  return Array.from({ length: pegs }, (_, i) =>
    i < feedback.right
      ? 'right'
      : i < feedback.right + feedback.wrong
        ? 'wrong'
        : 'none',
  )
}
