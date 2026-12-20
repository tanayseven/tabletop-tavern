/**
 * Short generated sound effects: a few oscillator notes scheduled on one Web
 * Audio context, so a game's sounds need no audio files at all.
 *
 * Shared by the coin toss and Snakes and Ladders. Each keeps its own notes and
 * its own rules for when to play; this owns only the audio context and the
 * scheduling.
 */

/** Start frequency, end frequency, start offset and duration, in Hz and seconds. */
export type Note = readonly [number, number, number, number]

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
    stop(time?: number): void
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
export function browserAudio(): AudioLike | null {
  const Context = (globalThis as { AudioContext?: new () => AudioLike })
    .AudioContext
  return Context ? new Context() : null
}

export interface ToneOptions {
  /** The oscillator's waveform: 'triangle' is soft, 'square' is chiptune. */
  wave: 'triangle' | 'square'
  /** Peak gain of each note. */
  volume: number
}

export interface Tones {
  /** Call from a press handler: browsers only allow audio after a gesture. */
  wake(): void
  /** Whether there is a context to play on yet. */
  readonly awake: boolean
  /** Schedules the notes from now, and returns a function that cuts them short. */
  play(notes: readonly Note[], options: ToneOptions): () => void
}

export function createTones(factory: AudioFactory = browserAudio): Tones {
  let audio: AudioLike | null = null

  return {
    wake() {
      try {
        audio ??= factory()
        if (audio?.state === 'suspended') void audio.resume()
      } catch {
        // Sound is a nicety: a webview that refuses it loses nothing, because
        // every sound in the app also has words on screen.
        audio = null
      }
    },
    get awake() {
      return audio !== null
    },
    play(notes, { wave, volume }) {
      const context = audio
      if (!context) return () => {}
      const now = context.currentTime
      const playing: ReturnType<AudioLike['createOscillator']>[] = []
      for (const [from, to, at, duration] of notes) {
        const osc = context.createOscillator()
        const gain = context.createGain()
        osc.type = wave
        osc.frequency.setValueAtTime(from, now + at)
        osc.frequency.exponentialRampToValueAtTime(to, now + at + duration)
        gain.gain.setValueAtTime(volume, now + at)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + at + duration)
        osc.connect(gain)
        gain.connect(context.destination)
        osc.start(now + at)
        osc.stop(now + at + duration + 0.02)
        playing.push(osc)
      }
      return () => {
        for (const osc of playing) {
          try {
            osc.stop()
          } catch {
            // Already finished.
          }
        }
      }
    },
  }
}
