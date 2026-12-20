import { describe, expect, it } from 'vitest'
import type { AudioLike } from '../tones'
import { createCoinSound, tossNotes } from './sound'
import { LAND_PCT, TOSS_MS, TURNS } from './timing'

function fakeAudio(state = 'running') {
  const started: { type: string; at: number }[] = []
  let stopped = 0
  const audio: AudioLike & { resumed: number } = {
    currentTime: 10,
    state,
    destination: {},
    resumed: 0,
    resume() {
      audio.resumed++
    },
    createOscillator() {
      const osc = {
        type: '',
        frequency: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        start: (at: number) => started.push({ type: osc.type, at }),
        stop: (at?: number) => {
          if (at === undefined) stopped++
        },
      }
      return osc
    },
    createGain: () => ({
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
      },
      connect: () => undefined,
    }),
  }
  return { audio, started, stoppedEarly: () => stopped }
}

describe('tossNotes', () => {
  it('flicks, ticks once per half-turn, and chimes as the coin settles', () => {
    const notes = tossNotes(false)
    // Flick, ticks, table tap, two-note chime.
    expect(notes).toHaveLength(1 + TURNS * 2 + 1 + 2)
    const end = Math.max(...notes.map(([, , at, d]) => at + d))
    // Nothing rings on long after the coin has stopped.
    expect(end).toBeLessThan(TOSS_MS / 1000 + 0.3)
  })

  it('ticks only while the coin is in the air', () => {
    const land = (TOSS_MS / 1000) * (LAND_PCT / 100)
    const ticks = tossNotes(false).slice(1, 1 + TURNS * 2)
    for (const [, , at, duration] of ticks) {
      expect(at + duration).toBeLessThanOrEqual(land)
    }
  })

  it('plays only the chime when motion is reduced', () => {
    const notes = tossNotes(true)
    expect(notes).toHaveLength(2)
    expect(notes[0][2]).toBe(0)
  })
})

describe('createCoinSound', () => {
  it('schedules square-wave notes from the current time', () => {
    const { audio, started } = fakeAudio()
    createCoinSound(() => audio).play(false)
    expect(started).toHaveLength(tossNotes(false).length)
    expect(started.every((n) => n.type === 'square')).toBe(true)
    expect(started[0].at).toBe(10)
  })

  it('cuts the toss short when asked', () => {
    const { audio, stoppedEarly } = fakeAudio()
    const stop = createCoinSound(() => audio).play(false)
    stop()
    expect(stoppedEarly()).toBe(tossNotes(false).length)
  })

  it('resumes a suspended context when woken', () => {
    const { audio } = fakeAudio('suspended')
    createCoinSound(() => audio).wake()
    expect(audio.resumed).toBe(1)
  })

  it('stays silent where there is no audio', () => {
    expect(() => createCoinSound(() => null).play(false)()).not.toThrow()
  })

  it('stays silent where audio refuses to start', () => {
    const sound = createCoinSound(() => {
      throw new Error('not allowed')
    })
    expect(() => sound.play(true)()).not.toThrow()
  })
})
