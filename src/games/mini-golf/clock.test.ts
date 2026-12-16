import { describe, expect, it } from 'vitest'
import { accumulate, MAX_CATCH_UP } from './clock'
import { DT } from './physics'

/** Feeds a run of redraws of `interval` seconds through the clock. */
function framesOver(interval: number, redraws: number, speed = 1): number {
  let carry = 0
  let frames = 0
  for (let i = 0; i < redraws; i++) {
    const r = accumulate(carry, interval, speed)
    carry = r.carry
    frames += r.frames
  }
  return frames
}

describe('the fixed-step clock', () => {
  it('runs 120 frames a second at any refresh rate', () => {
    expect(framesOver(1 / 60, 60)).toBe(120)
    expect(framesOver(1 / 144, 144)).toBe(120)
    expect(framesOver(1 / 30, 30)).toBe(120)
  })

  it('carries a part-frame over rather than dropping it', () => {
    const r = accumulate(0, DT * 1.5)
    expect(r.frames).toBe(1)
    expect(r.carry).toBeCloseTo(DT / 2)
    expect(accumulate(r.carry, DT / 2).frames).toBe(1)
  })

  it('runs no frames while no time passes, as when paused', () => {
    expect(accumulate(0, 0)).toEqual({ frames: 0, carry: 0 })
  })

  it('plays slow motion as the same frames, four times further apart', () => {
    expect(framesOver(1 / 60, 240, 0.25)).toBe(120)
  })

  it('does not replay a long stall in one burst', () => {
    expect(accumulate(0, 10).frames).toBe(Math.floor(MAX_CATCH_UP / DT + 1e-6))
  })
})
