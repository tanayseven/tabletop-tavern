/**
 * Four short generated tones. No audio files: each sound is one to three
 * oscillator notes, well under a second, so there is nothing to load.
 *
 * Two promises from the design doc live here. Nothing plays until `wake` has
 * been called from a press on the game screen -- so opening the game is always
 * silent -- and mute is remembered for the rest of the visit, which is why the
 * player is a module-level singleton rather than component state: it outlives
 * "Play Again" and a trip back to the menu, but not a reload.
 */

import {
  browserAudio,
  createTones,
  type AudioFactory,
  type Note,
} from '../shared/tones'

export type { AudioLike } from '../shared/tones'

export type SoundKind = 'roll' | 'ladder' | 'snake' | 'win'

export const SOUNDS: Readonly<Record<SoundKind, readonly Note[]>> = {
  roll: [
    [520, 520, 0, 0.05],
    [700, 700, 0.07, 0.05],
  ],
  // Ladders sweep up and snakes sweep down, so the two can't be confused.
  ladder: [[380, 900, 0, 0.35]],
  snake: [[900, 220, 0, 0.4]],
  win: [
    [523, 523, 0, 0.12],
    [659, 659, 0.13, 0.12],
    [784, 784, 0.26, 0.25],
  ],
}

export interface SoundPlayer {
  readonly muted: boolean
  setMuted(muted: boolean): void
  /** Call from a press handler: browsers only allow audio after a gesture. */
  wake(): void
  play(kind: SoundKind): void
}

export function createSoundPlayer(
  factory: AudioFactory = browserAudio,
): SoundPlayer {
  const tones = createTones(factory)
  let muted = $state(false)

  return {
    get muted() {
      return muted
    },
    setMuted(value: boolean) {
      muted = value
    },
    wake: tones.wake,
    play(kind: SoundKind) {
      if (muted) return
      tones.play(SOUNDS[kind], { wave: 'triangle', volume: 0.12 })
    },
  }
}

/** The one player the game screen uses, kept for the whole visit. */
export const sound = createSoundPlayer()
