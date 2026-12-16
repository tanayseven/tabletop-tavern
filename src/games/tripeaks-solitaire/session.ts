import type { Rng } from '../shared/difficulty'
import { MAX_DEAL } from './game'

/**
 * The options chosen during this visit. Opening the game again from the menu
 * starts at the options screen with these already selected, so they outlive
 * the component -- but not the page: nothing here is saved.
 */
export interface Options {
  connect: boolean
  /** The deal the options screen offers next. */
  deal: number
}

let remembered: Options | null = null

/**
 * The options to show. The first visit starts on King and Ace connecting
 * (the usual rule) and a random deal number, so two visits don't open on the
 * same layout.
 */
export function rememberedOptions(rng: Rng = Math.random): Options {
  remembered ??= { connect: true, deal: 1 + Math.floor(rng() * MAX_DEAL) }
  return { ...remembered }
}

export function rememberOptions(options: Options): void {
  remembered = { ...options }
}

/** For tests: forget the visit, as a fresh page load would. */
export function forgetOptions(): void {
  remembered = null
}
