import type { Rng } from './difficulty'

/**
 * Randomness that knows nothing about any one game: a shuffle, and a seeded
 * generator for anything that must come out the same from the same number.
 */

/** A Fisher-Yates shuffle into a new array; `items` is left untouched. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
