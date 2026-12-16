import type { Rng } from '../shared/difficulty'
import type { Level, PuzzleSpec } from './grid'
import { PUZZLES } from './puzzles'

/**
 * Which puzzle comes next. Each level keeps a shuffled deck of the puzzles not
 * yet seen this session; a puzzle is dealt from the top, and only when the deck
 * runs out is every puzzle of that level shuffled back in. So nothing repeats
 * until everything has been seen -- and a puzzle counts as seen the moment it
 * is dealt, so one abandoned half-way is not offered again straight away.
 */

export interface Deck {
  /** Ids still to be dealt, in order. */
  remaining: readonly string[]
  /** The id dealt last, so a fresh shuffle never starts with it. */
  last: string | null
}

export type Decks = Readonly<Partial<Record<Level, Deck>>>

export function puzzlesFor(
  level: Level,
  library: readonly PuzzleSpec[] = PUZZLES,
): PuzzleSpec[] {
  return library.filter((spec) => spec.level === level)
}

/** Fisher-Yates, driven by `rng` so tests can pin the order. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Deals the next puzzle of `level`, returning it and the decks after. */
export function deal(
  decks: Decks,
  level: Level,
  rng: Rng,
  library: readonly PuzzleSpec[] = PUZZLES,
): { spec: PuzzleSpec; decks: Decks } {
  const all = puzzlesFor(level, library)
  if (all.length === 0) throw new Error(`No ${level} puzzles`)

  const deck = decks[level] ?? { remaining: [], last: null }
  let remaining = deck.remaining.filter((id) =>
    all.some((spec) => spec.id === id),
  )
  if (remaining.length === 0) {
    const fresh = shuffle(
      all.map((spec) => spec.id),
      rng,
    )
    // The last of one round and the first of the next would otherwise be the
    // same puzzle back to back about once in every few rounds.
    if (fresh.length > 1 && fresh[0] === deck.last) {
      ;[fresh[0], fresh[1]] = [fresh[1], fresh[0]]
    }
    remaining = fresh
  }

  const [id, ...rest] = remaining
  const spec = all.find((candidate) => candidate.id === id)!
  return {
    spec,
    decks: { ...decks, [level]: { remaining: rest, last: id } },
  }
}
