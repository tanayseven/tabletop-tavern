import { HOLES } from './course'
import { newGame, step, strike, type Game, type GameEvent } from './game'

/**
 * Shared by the rules tests: a frozen position, and a shot played to rest.
 * Kept out of the test files themselves so ai.test.ts and game.test.ts build
 * positions the same way.
 */

export interface Position {
  players?: number
  /** Index into the nine holes; every position plays the whole course. */
  hole?: number
  ball?: [number, number]
  strokes?: number
  frame?: number
  scores?: (number | null)[][]
  order?: number[]
  turn?: number
}

export function position(p: Position = {}): Game {
  const players = p.players ?? 1
  const holes = HOLES.map((_, i) => i)
  let game = newGame({ players, holes, frame: p.frame ?? 0 })
  const hole = p.hole ?? 0
  const scores =
    p.scores?.map((row) => holes.map((_, h) => row[h] ?? null)) ?? game.scores
  game = {
    ...game,
    hole,
    scores,
    order: p.order ?? game.order,
    turn: p.turn ?? 0,
  }
  const at = p.ball ?? [HOLES[hole].tee.x, HOLES[hole].tee.y]
  return {
    ...game,
    ball: { x: at[0], y: at[1], vx: 0, vy: 0 },
    lastStruck: { x: at[0], y: at[1] },
    strokes: p.strokes ?? 0,
  }
}

/** Compass bearing (0 up the course, 90 right) to the rules' radians. */
export function compass(degrees: number): number {
  return ((degrees - 90) * Math.PI) / 180
}

/** Steps a rolling ball until it rests, drops, or is lost. */
export function rollOut(game: Game): { game: Game; events: GameEvent[] } {
  const events: GameEvent[] = []
  let g = game
  for (let i = 0; i < 10_000 && g.phase === 'rolling'; i++) {
    const r = step(g)
    g = r.game
    events.push(...r.events)
  }
  return { game: g, events }
}

/** Strikes at a compass bearing and percentage strength, then rolls out. */
export function putt(game: Game, degrees: number, percent: number) {
  return rollOut(strike(game, compass(degrees), percent / 100))
}

export function kinds(events: GameEvent[]): string[] {
  return events.map((e) => e.kind)
}
