import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APEX_PCT, LAND_PCT, TOSS_MS, TURNS } from './timing'

describe('coin toss timeline', () => {
  it('rises, falls and lands in order, in a second and a half or so', () => {
    expect(0 < APEX_PCT && APEX_PCT < LAND_PCT && LAND_PCT < 100).toBe(true)
    expect(TOSS_MS).toBeGreaterThanOrEqual(1000)
    expect(TOSS_MS).toBeLessThanOrEqual(2000)
    expect(Number.isInteger(TURNS)).toBe(true)
  })

  // Read from the project root: under jsdom, `import.meta.url` is an http:
  // URL, so it can't be handed to readFileSync.
  it('matches the hardcoded @keyframes offsets and duration in Coin.svelte', () => {
    const css = readFileSync('src/games/shared/coin/Coin.svelte', 'utf8')
    const offsets = [...css.matchAll(/^\s*([\d.]+)%\s*\{/gm)].map((m) =>
      Number(m[1]),
    )
    expect(offsets).toContain(APEX_PCT)
    expect(offsets).toContain(LAND_PCT)
    expect(css).toContain(`${TOSS_MS}ms`)
    // Heads lands after whole turns, tails half a turn later.
    expect(css).toContain(`${TURNS * 360}deg`)
    expect(css).toContain(`${TURNS * 360 + 180}deg`)
  })
})
