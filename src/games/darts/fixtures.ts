import { hitAt, targetPoint, type TargetId } from './board'
import type { Dart } from './game'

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
