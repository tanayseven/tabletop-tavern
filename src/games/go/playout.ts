import type { Rng } from '../shared/difficulty'
import {
  chainAt,
  count,
  neighbours,
  other,
  type Point,
  type Stone,
} from './board'

/**
 * Random play-outs: finishing a game at random from a position, many times
 * over, to guess who ends up owning each point. They drive the suggested
 * dead-stone marking and the Hard computer player.
 *
 * Thousands of these run per decision, so this file works on a mutable typed
 * array (0 empty, 1 Black, 2 White) with reusable scratch buffers instead of
 * the readable, immutable `Point[]` the rules use. The play-outs are a
 * heuristic, not the rules: they apply only the simple ko ban, which is
 * enough to keep a random game from cycling.
 */

type Code = 0 | 1 | 2

const CODE: Record<Stone, Code> = { black: 1, white: 2 }
const STONE: Record<1 | 2, Stone> = { 1: 'black', 2: 'white' }

/** Points visited per play-out are bounded by this many times the board area. */
export const PLAYOUT_MOVE_FACTOR = 3

/** Play-outs behind each suggested dead-stone marking. */
export const ESTIMATE_RUNS = 40

export function encode(points: readonly Point[]): Uint8Array {
  const codes = new Uint8Array(points.length)
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    codes[i] = p === null ? 0 : CODE[p]
  }
  return codes
}

function decode(codes: Uint8Array): Point[] {
  return Array.from(codes, (c) => (c === 0 ? null : STONE[c as 1 | 2]))
}

// Scratch space for flood fills, shared by every call. A generation counter
// stands in for clearing the visited marks between fills.
const MAX_POINTS = 19 * 19
const marks = new Uint32Array(MAX_POINTS)
const libertyMarks = new Uint32Array(MAX_POINTS)
const stack = new Int32Array(MAX_POINTS)
let generation = 0

function nextGeneration(): number {
  generation++
  if (generation === 0xffffffff) {
    marks.fill(0)
    libertyMarks.fill(0)
    generation = 1
  }
  return generation
}

/**
 * The liberties of the chain through `start`, counted up to `cap` and no
 * further — callers only ever ask "none?", "one?" or "two or more?".
 * Leaves the chain's stones in `stack[0..size)`; returns liberties and size.
 */
function scan(
  b: Uint8Array,
  near: readonly (readonly number[])[],
  start: number,
  cap: number,
): { liberties: number; size: number } {
  const g = nextGeneration()
  const colour = b[start]
  let size = 1
  let liberties = 0
  stack[0] = start
  marks[start] = g
  for (let k = 0; k < size; k++) {
    for (const j of near[stack[k]]) {
      if (b[j] === 0) {
        if (libertyMarks[j] !== g) {
          libertyMarks[j] = g
          liberties++
          if (liberties >= cap) return { liberties, size }
        }
      } else if (b[j] === colour && marks[j] !== g) {
        marks[j] = g
        stack[size++] = j
      }
    }
  }
  return { liberties, size }
}

/**
 * True when `index` is an eye of `colour`: every neighbour is its own stone,
 * and the diagonals don't make it a false eye. Filling one is never useful,
 * so neither the play-outs nor the computer players ever do it.
 */
export function isOwnEye(
  b: Uint8Array,
  size: number,
  index: number,
  colour: Code,
): boolean {
  if (b[index] !== 0) return false
  for (const j of neighbours(size)[index]) if (b[j] !== colour) return false
  const row = Math.floor(index / size)
  const col = index % size
  const enemy = 3 - colour
  let diagonals = 0
  let bad = 0
  for (const [dr, dc] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ]) {
    const r = row + dr
    const c = col + dc
    if (r < 0 || r >= size || c < 0 || c >= size) continue
    diagonals++
    if (b[r * size + c] === enemy) bad++
  }
  // On the edge or in a corner one enemy diagonal is already enough to make
  // the eye false; in the open it takes two.
  return diagonals < 4 ? bad === 0 : bad <= 1
}

/**
 * A move worth making in a random finish: legal under simple ko, and not a
 * self-atari — unless it captures, which always gives the stone room.
 */
function sensible(
  b: Uint8Array,
  near: readonly (readonly number[])[],
  index: number,
  colour: Code,
  ko: number,
): boolean {
  if (b[index] !== 0 || index === ko) return false
  const enemy = 3 - colour
  b[index] = colour
  let ok = false
  for (const j of near[index]) {
    if (b[j] === enemy && scan(b, near, j, 1).liberties === 0) {
      ok = true
      break
    }
  }
  if (!ok) ok = scan(b, near, index, 2).liberties >= 2
  b[index] = 0
  return ok
}

/** Plays `colour` at `index` in place; returns the new simple-ko point, or -1. */
function commit(
  b: Uint8Array,
  near: readonly (readonly number[])[],
  index: number,
  colour: Code,
): number {
  b[index] = colour
  const enemy = 3 - colour
  let taken = 0
  let takenAt = -1
  for (const j of near[index]) {
    if (b[j] !== enemy) continue
    const { liberties, size } = scan(b, near, j, 1)
    if (liberties > 0) continue
    for (let k = 0; k < size; k++) b[stack[k]] = 0
    taken += size
    takenAt = j
  }
  if (taken === 1) {
    const mine = scan(b, near, index, 2)
    if (mine.size === 1 && mine.liberties === 1) return takenAt
  }
  return -1
}

/**
 * Finishes the game at random from `start`, `toMove` first, and returns the
 * final board. Each side plays a random sensible point that isn't its own eye,
 * and passes when none is left; two passes, or the move cap, end it.
 */
export function playout(
  start: readonly Point[] | Uint8Array,
  size: number,
  toMove: Stone,
  rng: Rng,
): Point[] {
  const b = start instanceof Uint8Array ? start.slice() : encode(start)
  const near = neighbours(size)
  const area = size * size
  const empties = new Int32Array(area)
  let colour: Code = CODE[toMove]
  let passes = 0
  let ko = -1

  for (let m = 0; m < area * PLAYOUT_MOVE_FACTOR && passes < 2; m++) {
    let n = 0
    for (let i = 0; i < area; i++) if (b[i] === 0) empties[n++] = i
    let chosen = -1
    while (n > 0) {
      const k = Math.floor(rng() * n)
      const i = empties[k]
      empties[k] = empties[--n]
      if (!isOwnEye(b, size, i, colour) && sensible(b, near, i, colour, ko)) {
        chosen = i
        break
      }
    }
    if (chosen < 0) {
      passes++
      ko = -1
    } else {
      passes = 0
      ko = commit(b, near, chosen, colour)
    }
    colour = (3 - colour) as Code
  }
  return decode(b)
}

/**
 * The suggested marking: chains whose points, over many random finishes,
 * mostly end up counting for the other colour. A suggestion, not a ruling —
 * the players can change it, and in a fight it is sometimes wrong.
 */
export function estimateDead(
  points: readonly Point[],
  size: number,
  toMove: Stone,
  rng: Rng,
  runs = ESTIMATE_RUNS,
): Set<number> {
  const lost = new Float64Array(points.length)
  const codes = encode(points)
  for (let k = 0; k < runs; k++) {
    const { owner } = count(playout(codes, size, toMove, rng), size)
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      if (p !== null && owner[i] === other(p)) lost[i]++
    }
  }

  const dead = new Set<number>()
  const done = new Set<number>()
  for (let i = 0; i < points.length; i++) {
    if (points[i] === null || done.has(i)) continue
    const { stones } = chainAt(points, size, i)
    let sum = 0
    for (const s of stones) {
      done.add(s)
      sum += lost[s]
    }
    if (sum / stones.length / runs > 0.5) for (const s of stones) dead.add(s)
  }
  return dead
}
