import { DT } from './physics'

/**
 * The real-time clock, kept apart from the screen. The display redraws as
 * often as it likes; the rules always advance in whole frames of `DT`, so a
 * 60 Hz and a 144 Hz screen play the same shot identically.
 */

/**
 * The most real time one redraw may catch up on. A longer gap (a stalled tab,
 * a debugger) is dropped rather than replayed in a burst.
 */
export const MAX_CATCH_UP = 0.25

export interface Accumulated {
  /** Whole frames to run now. */
  frames: number
  /** Time carried over to the next redraw, always under one frame. */
  carry: number
}

/**
 * How many frames are due after `elapsed` seconds of real time, given the
 * time `carry`-ed from last time. `speed` below 1 is slow motion: the same
 * frames, just further apart, so the shot ends identically.
 */
export function accumulate(
  carry: number,
  elapsed: number,
  speed = 1,
): Accumulated {
  let acc = carry + Math.max(0, Math.min(MAX_CATCH_UP, elapsed)) * speed
  let frames = 0
  // A hair of tolerance so 1/120 s of float time counts as one frame, not
  // 0.9999999 of one.
  while (acc >= DT - 1e-9) {
    acc -= DT
    frames++
  }
  return { frames, carry: Math.max(0, acc) }
}
