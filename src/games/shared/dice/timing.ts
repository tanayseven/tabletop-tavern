/**
 * The roll's timeline. Die.svelte hardcodes the same duration in its tumble
 * (a keyframe selector can't use var()); timing.test.ts pins the two.
 */

/** From pressing Roll to the dice settling on their faces. */
export const ROLL_MS = 700

/** How often a tumbling die flicks to another face. */
export const FLICK_MS = 80
