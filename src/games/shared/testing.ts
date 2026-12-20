import type { Rng } from './difficulty'

/**
 * Test-only helpers shared by every game's tests. Nothing the app ships
 * imports this file.
 */

/**
 * A tiny seeded linear congruential generator, so a test that wants "random"
 * play gets the same play every run. Many tests pin positions and outcomes
 * reached through it, so its sequence must not change. Shipped code that
 * needs a seeded stream uses `seededRng` from `random.ts` instead.
 */
export function seededLcg(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}
