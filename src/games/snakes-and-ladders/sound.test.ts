import { describe, expect, it } from 'vitest'
import {
  createSoundPlayer,
  SOUNDS,
  type AudioLike,
  type SoundKind,
} from './sound.svelte'

/** A stand-in for AudioContext that counts the notes it was asked to play. */
function fakeAudio() {
  const started: number[] = []
  const param = {
    setValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  }
  const audio: AudioLike = {
    currentTime: 0,
    state: 'running',
    destination: {},
    resume: () => undefined,
    createOscillator: () => ({
      type: '',
      frequency: param,
      connect: () => undefined,
      start: (time: number) => started.push(time),
      stop: () => undefined,
    }),
    createGain: () => ({ gain: param, connect: () => undefined }),
  }
  let created = 0
  const factory = () => {
    created += 1
    return audio
  }
  return { factory, started, created: () => created }
}

const KINDS: SoundKind[] = ['roll', 'ladder', 'snake', 'win']

describe('sound', () => {
  it('gives a roll, a ladder, a snake and a win their own short sound', () => {
    const shapes = KINDS.map((kind) => JSON.stringify(SOUNDS[kind]))
    expect(new Set(shapes).size).toBe(4)
    for (const kind of KINDS) {
      const end = Math.max(...SOUNDS[kind].map(([, , at, d]) => at + d))
      expect(end).toBeLessThan(1)
    }
  })

  it('sweeps up for a ladder and down for a snake', () => {
    const [[ladderFrom, ladderTo]] = SOUNDS.ladder
    const [[snakeFrom, snakeTo]] = SOUNDS.snake
    expect(ladderTo).toBeGreaterThan(ladderFrom)
    expect(snakeTo).toBeLessThan(snakeFrom)
  })

  it('plays nothing, and makes no audio, until woken by a press', () => {
    const fake = fakeAudio()
    const player = createSoundPlayer(fake.factory)
    player.play('roll')
    expect(fake.created()).toBe(0)
    expect(fake.started).toHaveLength(0)

    player.wake()
    player.play('roll')
    expect(fake.started).toHaveLength(SOUNDS.roll.length)
  })

  it('is on by default, and mute silences every sound', () => {
    const fake = fakeAudio()
    const player = createSoundPlayer(fake.factory)
    expect(player.muted).toBe(false)
    player.wake()
    player.setMuted(true)
    for (const kind of KINDS) player.play(kind)
    expect(fake.started).toHaveLength(0)

    player.setMuted(false)
    player.play('win')
    expect(fake.started).toHaveLength(SOUNDS.win.length)
  })

  it('carries on silently where there is no audio at all', () => {
    const player = createSoundPlayer(() => null)
    player.wake()
    expect(() => player.play('snake')).not.toThrow()
  })
})
