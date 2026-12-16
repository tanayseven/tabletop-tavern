import type { Rng } from '../shared/difficulty'
import {
  chainAt,
  count,
  emptyPoints,
  other,
  placeStone,
  positionKey,
  type Count,
  type Placement,
  type Point,
  type Size,
  type Stone,
} from './board'
import { estimateDead } from './playout'

export type { Point, Size, Stone } from './board'

/**
 * `play` while stones are being placed, `marking` once both players have
 * passed and are agreeing on the dead stones, `over` once it is decided.
 */
export type Phase = 'play' | 'marking' | 'over'

export type LastMove =
  | { readonly kind: 'place'; readonly stone: Stone; readonly point: number }
  | { readonly kind: 'pass'; readonly stone: Stone }

export type Result =
  | { readonly kind: 'resign'; readonly winner: Stone }
  | {
      readonly kind: 'count'
      readonly winner: Stone
      readonly black: number
      readonly white: number
      readonly margin: number
    }

/** Why a stone was not placed. Every one leaves the same player to move. */
export type Refusal = 'occupied' | 'suicide' | 'repeat' | 'not-playing'

/**
 * A game of Go. Immutable: every move returns a new `Game`, so the component
 * can compare snapshots by identity, just as the Tic Tac Toe games do.
 */
export interface Game {
  readonly size: Size
  readonly points: readonly Point[]
  /** Black always moves first; the coin toss decides colours, not order. */
  readonly turn: Stone
  /** Stones each side has taken. Shown for interest; area counting ignores it. */
  readonly captures: Readonly<Record<Stone, number>>
  /** Every whole-board position so far, for the no-repetition rule. */
  readonly history: ReadonlySet<string>
  /** Passes in a row; two end play. */
  readonly passes: number
  /** Moves made, passes included. The computer's safety net counts these. */
  readonly moves: number
  readonly last: LastMove | null
  readonly phase: Phase
  /** Stones marked dead, while marking. */
  readonly dead: ReadonlySet<number>
  /** The marking the game suggested when marking began. */
  readonly suggested: ReadonlySet<number>
  readonly result: Result | null
}

export function newGame(size: Size): Game {
  const points = emptyPoints(size)
  return {
    size,
    points,
    turn: 'black',
    captures: { black: 0, white: 0 },
    history: new Set([positionKey(points)]),
    passes: 0,
    moves: 0,
    last: null,
    phase: 'play',
    dead: new Set(),
    suggested: new Set(),
    result: null,
  }
}

/**
 * The board after the player to move places a stone at `index`, without
 * building the next `Game` — what the computer players use to weigh every
 * point cheaply.
 */
export function tryPlace(game: Game, index: number): Placement | Refusal {
  if (game.phase !== 'play') return 'not-playing'
  const placed = placeStone(game.points, game.size, index, game.turn)
  if (typeof placed === 'string') return placed
  if (game.history.has(positionKey(placed.points))) return 'repeat'
  return placed
}

/**
 * The game after the player to move places a stone at `index`, or the reason
 * they may not. Suicide and repeating any earlier whole-board position (which
 * covers ko and every longer cycle) are refused.
 */
export function attempt(game: Game, index: number): Game | Refusal {
  const placed = tryPlace(game, index)
  if (typeof placed === 'string') return placed
  const key = positionKey(placed.points)

  return {
    ...game,
    points: placed.points,
    turn: other(game.turn),
    captures: {
      ...game.captures,
      [game.turn]: game.captures[game.turn] + placed.captured.length,
    },
    history: new Set(game.history).add(key),
    passes: 0,
    moves: game.moves + 1,
    last: { kind: 'place', stone: game.turn, point: index },
  }
}

export function isRefusal(value: Game | Refusal): value is Refusal {
  return typeof value === 'string'
}

/** Every point the player to move may place a stone on. */
export function legalPoints(game: Game): number[] {
  const legal: number[] = []
  for (let i = 0; i < game.points.length; i++) {
    if (game.points[i] === null && typeof tryPlace(game, i) !== 'string') {
      legal.push(i)
    }
  }
  return legal
}

/**
 * The player to move passes. The second pass in a row ends play and starts
 * marking, with a suggested marking from random play-outs — which is the one
 * reason this needs an `Rng`.
 */
export function pass(game: Game, rng: Rng): Game {
  if (game.phase !== 'play') return game
  const passed: Game = {
    ...game,
    turn: other(game.turn),
    passes: game.passes + 1,
    moves: game.moves + 1,
    last: { kind: 'pass', stone: game.turn },
  }
  if (passed.passes < 2) return passed
  const suggested = estimateDead(passed.points, passed.size, passed.turn, rng)
  return { ...passed, phase: 'marking', suggested, dead: suggested }
}

/** The player to move resigns; the other side wins with no counting. */
export function resign(game: Game): Game {
  if (game.phase !== 'play') return game
  return {
    ...game,
    phase: 'over',
    result: { kind: 'resign', winner: other(game.turn) },
  }
}

/** While marking, flips the whole chain through `index` between dead and alive. */
export function toggleDead(game: Game, index: number): Game {
  if (game.phase !== 'marking' || game.points[index] === null) return game
  const { stones } = chainAt(game.points, game.size, index)
  const dead = new Set(game.dead)
  const nowDead = !dead.has(index)
  for (const s of stones) {
    if (nowDead) dead.add(s)
    else dead.delete(s)
  }
  return { ...game, dead }
}

/**
 * Back to play after a disagreement about the dead stones. The marking is
 * cleared, and the turn carries on as if the second pass had just been made —
 * so one more pass does not end play by itself.
 */
export function resume(game: Game): Game {
  if (game.phase !== 'marking') return game
  return { ...game, phase: 'play', passes: 0, dead: new Set(), last: null }
}

/** The count with the current marking lifted. */
export function currentCount(game: Game): Count {
  return count(game.points, game.size, game.dead)
}

/** Accepts the current marking and ends the game on the count. */
export function acceptScore(game: Game): Game {
  if (game.phase !== 'marking') return game
  const { black, white } = currentCount(game)
  return {
    ...game,
    phase: 'over',
    result: {
      kind: 'count',
      // Komi's half point means the two totals are never equal.
      winner: black > white ? 'black' : 'white',
      black,
      white,
      margin: Math.abs(black - white),
    },
  }
}
