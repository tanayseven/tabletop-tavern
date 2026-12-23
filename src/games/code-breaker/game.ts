import {
  PRESETS,
  randomCode,
  score,
  type Code,
  type Colour,
  type Feedback,
  type Preset,
  type PuzzleDifficulty,
  type Rng,
} from './code'
import { plural } from '../shared/text'

/** One slot of the row being entered: a colour, or empty. */
export type Slot = Colour | null

/** A submitted guess, fixed in place with its feedback. */
export interface Row {
  readonly guess: Code
  readonly feedback: Feedback
}

/**
 * A game in progress. Immutable: every move returns a new game, or the *same*
 * game when the move does nothing, so callers can detect a no-op without
 * duplicating the guards -- the convention Tic Tac Toe's `place` set.
 */
export interface Game {
  readonly difficulty: PuzzleDifficulty
  readonly preset: Preset
  /** The secret. The screen shows it only once `status` is no longer playing. */
  readonly code: Code
  /** Every submitted guess, first guess first. */
  readonly rows: readonly Row[]
  /** The row being entered, one slot per peg. */
  readonly current: readonly Slot[]
}

export type Status =
  { kind: 'playing' } | { kind: 'won'; guesses: number } | { kind: 'lost' }

/** A new game with a secret code dealt by `rng`. */
export function newGame(difficulty: PuzzleDifficulty, rng: Rng): Game {
  return gameWithCode(difficulty, randomCode(PRESETS[difficulty], rng))
}

/** A new game with a known code -- for fixed positions and tests. */
export function gameWithCode(difficulty: PuzzleDifficulty, code: Code): Game {
  const preset = PRESETS[difficulty]
  return {
    difficulty,
    preset,
    code: [...code],
    rows: [],
    current: Array<Slot>(preset.pegs).fill(null),
  }
}

export function status(game: Game): Status {
  const last = game.rows.at(-1)
  if (last && last.feedback.right === game.preset.pegs) {
    return { kind: 'won', guesses: game.rows.length }
  }
  if (game.rows.length >= game.preset.guesses) return { kind: 'lost' }
  return { kind: 'playing' }
}

export function isOver(game: Game): boolean {
  return status(game).kind !== 'playing'
}

export function slotsLeft(game: Game): number {
  return game.current.filter((slot) => slot === null).length
}

export function filledCount(game: Game): number {
  return game.preset.pegs - slotsLeft(game)
}

export function canSubmit(game: Game): boolean {
  return !isOver(game) && slotsLeft(game) === 0
}

function withCurrent(game: Game, index: number, slot: Slot): Game {
  const current = [...game.current]
  current[index] = slot
  return { ...game, current }
}

/**
 * Puts `colour` in the leftmost empty slot. Does nothing when the row is full,
 * the game is over, or the preset has no such colour.
 */
export function press(game: Game, colour: Colour): Game {
  if (isOver(game)) return game
  if (!Number.isInteger(colour) || colour < 1 || colour > game.preset.colours)
    return game
  const index = game.current.indexOf(null)
  if (index === -1) return game
  return withCurrent(game, index, colour)
}

/** Empties one slot of the current row, leaving the others where they are. */
export function emptySlot(game: Game, index: number): Game {
  if (isOver(game)) return game
  if (game.current[index] == null) return game
  return withCurrent(game, index, null)
}

/** Empties the rightmost filled slot. With nothing filled, does nothing. */
export function deleteLast(game: Game): Game {
  if (isOver(game)) return game
  for (let i = game.current.length - 1; i >= 0; i--) {
    if (game.current[i] !== null) return withCurrent(game, i, null)
  }
  return game
}

/**
 * Scores the current row and fixes it in place. Does nothing until every slot
 * is filled. Repeats are allowed in a guess on every preset, even Easy, and so
 * is a guess already ruled out: it simply uses up a guess.
 */
export function submit(game: Game): Game {
  if (!canSubmit(game)) return game
  const guess = game.current as Code
  return {
    ...game,
    rows: [...game.rows, { guess, feedback: score(game.code, guess) }],
    current: Array<Slot>(game.preset.pegs).fill(null),
  }
}

/**
 * The status line in two halves: the count, which a screen may draw as a tile
 * instead, and what is worth saying besides. They join up as `statusText`.
 */
export function statusParts(game: Game): { count: string; note: string } {
  const s = status(game)
  if (s.kind === 'won') {
    return {
      count: '',
      note: `Code cracked in ${plural(s.guesses, 'guess', 'guesses')}!`,
    }
  }
  if (s.kind === 'lost') {
    return {
      count: '',
      note: `Out of guesses — the code was ${game.code.join(' ')}.`,
    }
  }
  const left = slotsLeft(game)
  return {
    count: `Guess ${game.rows.length + 1} of ${game.preset.guesses} — `,
    note: left ? `${plural(left, 'slot')} to fill` : 'ready to submit',
  }
}

/** The status line, in the same words at every difficulty. */
export function statusText(game: Game): string {
  const { count, note } = statusParts(game)
  return count + note
}

/** A submitted row as one line of text, for screen readers. */
export function describeRow(row: Row, number: number): string {
  return (
    `Guess ${number}: ${row.guess.join(' ')} — ` +
    `${row.feedback.right} right place, ${row.feedback.wrong} wrong place`
  )
}

/**
 * The colour a number key presses, or `null`. Keys for colours this preset
 * doesn't have -- 7 and 8 off Hard, 9 and 0 always -- press nothing.
 */
export function colourForKey(game: Game, key: string): Colour | null {
  if (!/^[1-9]$/.test(key)) return null
  const colour = Number(key)
  return colour <= game.preset.colours ? colour : null
}
