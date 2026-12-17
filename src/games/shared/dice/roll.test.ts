import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRoller } from './roll.svelte'
import { ROLL_MS } from './timing'

/** A browser that animates: matchMedia exists and reduce doesn't match. */
function allowMotion() {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
}

describe('createRoller', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('applies the result at once when motion is reduced', () => {
    const roller = createRoller()
    const commit = vi.fn()
    roller.roll(commit)
    expect(commit).toHaveBeenCalledOnce()
    expect(roller.rolling).toBe(false)
  })

  it('holds the result back until the dice settle', () => {
    allowMotion()
    vi.useFakeTimers()
    const roller = createRoller()
    const commit = vi.fn()

    roller.roll(commit)
    expect(roller.rolling).toBe(true)
    vi.advanceTimersByTime(ROLL_MS - 1)
    expect(commit).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledOnce()
    expect(roller.rolling).toBe(false)
  })

  it('ignores a second roll while the dice are in the air', () => {
    allowMotion()
    vi.useFakeTimers()
    const roller = createRoller()
    const first = vi.fn()
    const second = vi.fn()

    roller.roll(first)
    roller.roll(second)
    vi.advanceTimersByTime(ROLL_MS)
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
  })

  it('drops a pending roll when cancelled', () => {
    allowMotion()
    vi.useFakeTimers()
    const roller = createRoller()
    const commit = vi.fn()

    roller.roll(commit)
    roller.cancel()
    expect(roller.rolling).toBe(false)
    vi.advanceTimersByTime(ROLL_MS)
    expect(commit).not.toHaveBeenCalled()
  })
})
