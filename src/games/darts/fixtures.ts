import type { Rng } from '../shared/difficulty'
import { hitAt, targetPoint, type TargetId } from './board'
import type { Dart } from './game'

/** A small seeded generator (mulberry32), so random tests replay exactly. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A dart landing exactly in the middle of a named target. */
export function dartAt(id: TargetId): Dart {
  const at = targetPoint(id)
  return { hit: hitAt(at), at }
}

/** A dart off the board. */
export const MISS_DART: Dart = (() => {
  const at = { x: 0, y: 200 }
  return { hit: hitAt(at), at }
})()
