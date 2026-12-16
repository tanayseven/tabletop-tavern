import type { SuitCount } from './cards'

/**
 * The suit choice, remembered for the rest of the session and no longer: it
 * defaults to One suit at each launch, as the design doc settles. A module
 * variable rather than component state, because the component is torn down
 * every time the player goes back to the menu.
 */
let last: SuitCount = 1

export function lastSuits(): SuitCount {
  return last
}

export function rememberSuits(suits: SuitCount): void {
  last = suits
}

/** For tests: back to a fresh launch. */
export function forgetSuits(): void {
  last = 1
}
