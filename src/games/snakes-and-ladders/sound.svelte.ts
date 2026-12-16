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

export type SoundKind = 'roll' | 'ladder' | 'snake' | 'win'

/** Start frequency, end frequency, start offset and duration, in Hz and seconds. */
type Note = readonly [number, number, number, number]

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

/** The slice of the Web Audio API this file uses, so tests can fake it. */
export interface AudioLike {
  readonly currentTime: number
  readonly state: string
  readonly destination: unknown
  resume(): Promise<void> | void
  createOscillator(): {
    type: string
    frequency: {
      setValueAtTime(value: number, time: number): unknown
      exponentialRampToValueAtTime(value: number, time: number): unknown
    }
    connect(node: unknown): unknown
    start(time: number): void
    stop(time: number): void
  }
  createGain(): {
    gain: {
      setValueAtTime(value: number, time: number): unknown
      exponentialRampToValueAtTime(value: number, time: number): unknown
    }
    connect(node: unknown): unknown
  }
}

export type AudioFactory = () => AudioLike | null

/** The browser's AudioContext, where there is one. jsdom has none. */
function browserAudio(): AudioLike | null {
  const Context = (globalThis as { AudioContext?: new () => AudioLike })
    .AudioContext
  return Context ? new Context() : null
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
  let audio: AudioLike | null = null
  let muted = $state(false)

  return {
    get muted() {
      return muted
    },
    setMuted(value: boolean) {
      muted = value
    },
    wake() {
      try {
        audio ??= factory()
        if (audio?.state === 'suspended') void audio.resume()
      } catch {
        // Sound is a nicety; a webview that refuses it loses nothing, because
        // the status line says everything a sound does.
        audio = null
      }
    },
    play(kind: SoundKind) {
      if (muted || !audio) return
      const now = audio.currentTime
      for (const [from, to, at, duration] of SOUNDS[kind]) {
        const osc = audio.createOscillator()
        const gain = audio.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(from, now + at)
        osc.frequency.exponentialRampToValueAtTime(to, now + at + duration)
        gain.gain.setValueAtTime(0.12, now + at)
        gain.gain.exponentialRampToValueAtTime(0.001, now + at + duration)
        osc.connect(gain)
        gain.connect(audio.destination)
        osc.start(now + at)
        osc.stop(now + at + duration + 0.02)
      }
    },
  }
}

/** The one player the game screen uses, kept for the whole visit. */
export const sound = createSoundPlayer()
