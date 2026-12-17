/**
 * The coin toss's timeline. Coin.svelte hardcodes the same offsets in its
 * @keyframes (a keyframe selector can't use var()), and timing.test.ts pins
 * the two together.
 */

/** From the call to the coin settling on the table. */
export const TOSS_MS = 1600

/** Highest point of the flight, as a share of the toss. */
export const APEX_PCT = 42
/** First touch of the table; a small bounce follows. */
export const LAND_PCT = 84

/** Whole turns the coin makes in the air. */
export const TURNS = 5
