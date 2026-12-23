import type { Game } from './game'

/** The word this change found, or null: a failed selection isn't recorded. */
export function foundText(before: Game, after: Game): string | null {
  return after.found.length > before.found.length
    ? `Found ${after.found.at(-1)}`
    : null
}
