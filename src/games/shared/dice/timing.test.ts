import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FLICK_MS, ROLL_MS } from './timing'

describe('dice roll timeline', () => {
  it('settles in well under a second, flicking through several faces', () => {
    expect(ROLL_MS).toBeGreaterThanOrEqual(400)
    expect(ROLL_MS).toBeLessThan(1000)
    expect(FLICK_MS).toBeLessThan(ROLL_MS / 4)
  })

  // Read from the project root: under jsdom, `import.meta.url` is an http:
  // URL, so it can't be handed to readFileSync.
  it('matches the hardcoded tumble in Die.svelte', () => {
    const css = readFileSync('src/games/shared/dice/Die.svelte', 'utf8')
    expect(css).toMatch(new RegExp(`animation: tumble ${ROLL_MS}ms`))
    // The tumble ends where it started, a whole turn later, so the settled
    // die is upright whatever moment the timer fires.
    expect(css).toMatch(
      /100% \{\s*transform: translateY\(0\) rotate\(-360deg\)/,
    )
  })
})
