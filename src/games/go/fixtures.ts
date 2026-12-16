import type { Rng } from '../shared/difficulty'
import { parseCoordinate, positionKey, type Point, type Size } from './board'
import { attempt, isRefusal, newGame, pass, type Game } from './game'

/**
 * Test support only: positions built the way the design doc's test cases
 * build them. Nothing in the game imports this file.
 */

/** Two walls of stones, one per column, built up from row 1 — the doc's `walls`. */
export function walls(a: string, b: string): string {
  return Array.from({ length: 9 }, (_, k) => `${a}${k + 1} ${b}${k + 1}`).join(
    ' ',
  )
}

/** The doc's named positions, as move lists from an empty 9x9 board. */
export const KO = 'E6 F6 D5 G5 E4 F4 A9 E5'
export const TWO_TARGETS =
  'B5 A5 G4 B6 G5 B4 G6 F4 A1 F5 B1 F6 C1 G3 D1 G7 E1 H4 F1 H6 J1'
export const EVEN = walls('D', 'F')
export const DEAD_CHAIN = `${walls('C', 'D')} A1 B5 A9 B6 pass pass`

/** A small seeded generator, so random play replays identically. */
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

/**
 * Replays a list such as "E5 E6 pass D4" from an empty board, Black first,
 * through the real rules, and throws on anything refused.
 */
export function replay(moves: string, size: Size = 9, rng: Rng = seeded(1)) {
  let game = newGame(size)
  for (const move of moves.split(/\s+/).filter(Boolean)) {
    if (move === 'pass') {
      game = pass(game, rng)
      continue
    }
    const next = attempt(game, at(move, size))
    if (isRefusal(next)) throw new Error(`illegal move ${move}: ${next}`)
    game = next
  }
  return game
}

/** A point by name, throwing on a typo rather than quietly playing -1. */
export function at(name: string, size: Size = 9): number {
  const index = parseCoordinate(size, name)
  if (index < 0) throw new Error(`no point ${name} on ${size}x${size}`)
  return index
}

/**
 * A game standing at a drawn position, for shapes too long to reach by
 * replaying moves: `X` Black, `O` White, `.` empty, top row first. Its
 * history holds only this position.
 */
export function fromDiagram(rows: string[], turn: Game['turn']): Game {
  const size = rows.length as Size
  const points: Point[] = rows
    .join('')
    .replace(/\s/g, '')
    .split('')
    .map((c) => (c === 'X' ? 'black' : c === 'O' ? 'white' : null))
  return {
    ...newGame(size),
    points,
    turn,
    history: new Set([positionKey(points)]),
  }
}
