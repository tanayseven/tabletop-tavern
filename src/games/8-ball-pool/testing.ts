import type { Rng } from '../shared/difficulty'
import {
  gameOf,
  resolve,
  type Game,
  type Group,
  type InHand,
  type Seat,
} from './game'
import { runToRest, strike, unit, type Ball, type Shot } from './table'

/**
 * Fixtures shared by this game's tests. Not imported by the game itself.
 */

/** A small seeded generator, so racks and the computer stay reproducible. */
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

export const SOLIDS: [Group, Group] = ['solids', 'stripes']

export interface Layout {
  cue: [number, number]
  /** The object balls on the table, by number; every other one is down. */
  balls: Record<number, [number, number]>
  turn?: Seat
  breaker?: Seat
  groups?: [Group, Group] | null
  inHand?: InHand
  kitchenRule?: boolean
  called?: number | null
  dry?: number
}

/** A fixed position: the listed balls on the table, the rest already down. */
export function layout(o: Layout): Game {
  const balls: Ball[] = [{ id: 0, x: o.cue[0], y: o.cue[1], down: false }]
  for (let id = 1; id <= 15; id++) {
    const at = o.balls[id]
    balls.push(
      at
        ? { id, x: at[0], y: at[1], down: false }
        : { id, x: 0, y: 0, down: true },
    )
  }
  return gameOf({
    balls,
    turn: o.turn ?? 0,
    breaker: o.breaker ?? 0,
    groups: o.groups ?? null,
    inHand: o.inHand ?? null,
    kitchenRule: o.kitchenRule ?? false,
    called: o.called ?? null,
    dry: o.dry ?? 0,
  })
}

/** Six spots out of everyone's way, for balls a layout needs but no shot uses. */
const PARK: [number, number][] = [
  [4, 58],
  [4, 63],
  [8.5, 60.5],
  [4, 68],
  [8.5, 65.5],
  [13, 63],
]

export function park(ids: number[]): Record<number, [number, number]> {
  return Object.fromEntries(ids.map((id, i) => [id, PARK[i]]))
}

/** Shoots the cue ball at the point `at`, runs it to rest and applies the rules. */
export function shoot(
  game: Game,
  at: [number, number],
  power: number,
  rng: Rng = seeded(1),
): { game: Game; shot: Shot } {
  const cue = game.balls[0]
  const shot = runToRest(
    strike(game.balls, unit(at[0] - cue.x, at[1] - cue.y), power),
  )
  return { game: resolve(game, shot, rng), shot }
}

export const dropped = (shot: Shot) => shot.drops.map((d) => d.id)
