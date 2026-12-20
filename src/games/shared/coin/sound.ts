/**
 * The coin toss's sound: a retro, 16-bit-console style effect generated with
 * square-wave oscillators, so there is no audio file to load or license.
 *
 * It follows the toss's own timeline: a flick as the coin leaves the thumb, a
 * tick for every half-turn in the air, a soft tap where it bounces, and a
 * two-note chime as it settles. With reduced motion the coin lands at once, so
 * only the chime plays.
 */

import {
  browserAudio,
  createTones,
  type AudioFactory,
  type Note,
} from '../tones'
import { LAND_PCT, TOSS_MS, TURNS } from './timing'

const TOSS_S = TOSS_MS / 1000
const LAND_S = (TOSS_S * LAND_PCT) / 100

/** The coin settling: the classic rising two-note pickup chime (B5, E6). */
const CHIME: readonly Note[] = [
  [988, 988, 0, 0.07],
  [1319, 1319, 0.07, 0.3],
]

/** The notes for one toss, timed against the coin's flight. */
export function tossNotes(reducedMotion: boolean): Note[] {
  if (reducedMotion) return [...CHIME]

  const notes: Note[] = [
    // The flick: a quick upward sweep.
    [320, 1250, 0, 0.09],
  ]

  // One tick per half-turn, alternating pitch so the spin reads as a spin.
  const ticks = TURNS * 2
  const start = 0.12
  const gap = (LAND_S - start) / ticks
  for (let i = 0; i < ticks; i++) {
    const pitch = i % 2 === 0 ? 1480 : 1760
    notes.push([pitch, pitch, start + i * gap, 0.025])
  }

  // The first touch of the table, then the chime as it settles after the
  // bounce.
  notes.push([660, 440, LAND_S, 0.05])
  const settle = LAND_S + (TOSS_S - LAND_S) / 2
  for (const [from, to, at, duration] of CHIME) {
    notes.push([from, to, settle + at, duration])
  }
  return notes
}

/** Square waves are loud; this keeps the effect beneath conversation level. */
const VOLUME = 0.05

export interface CoinSound {
  /** Call from a press handler: browsers only allow audio after a gesture. */
  wake(): void
  /** Plays one toss and returns a function that cuts it short. */
  play(reducedMotion: boolean): () => void
}

export function createCoinSound(
  factory: AudioFactory = browserAudio,
): CoinSound {
  const tones = createTones(factory)
  return {
    wake: tones.wake,
    play(reducedMotion) {
      // A computer opponent's call comes with no press; the page has had one
      // by then, so waking here is still allowed.
      tones.wake()
      return tones.play(tossNotes(reducedMotion), {
        wave: 'square',
        volume: VOLUME,
      })
    },
  }
}

/** One player for the whole app, so every game shares one audio context. */
export const coinSound = createCoinSound()
