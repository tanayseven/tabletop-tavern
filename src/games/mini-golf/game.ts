import { HOLES, parOf, type Hole, type Point } from './course'
import { launch, rollFrame, settle, type Ball } from './physics'

/**
 * The rules of a round: strokes, penalties, the six-stroke limit, order of
 * play and scoring. Every function returns a fresh game rather than changing
 * the one it was given.
 *
 * Players are numbered from 0 by seat; "Player 1" is seat 0.
 */

/** Strokes and penalty strokes together may not pass this on one hole. */
export const MAX_STROKES = 6
/** What a player scores for a hole they had to pick up on. */
export const PICKUP_SCORE = 7

export type Phase = 'aim' | 'rolling' | 'over'

export interface Game {
  /** How many seats are playing, 1 to 4. */
  players: number
  /** The holes this round plays, as indices into `HOLES`. */
  holes: readonly number[]
  /** Which of `holes` is being played. */
  hole: number
  /** Per player, per hole of the round; `null` until that hole is finished. */
  scores: readonly (readonly (number | null)[])[]
  /** Seats in the order they play the current hole. */
  order: readonly number[]
  /** Index into `order` of the player whose ball is on the course. */
  turn: number
  /** Frames of game time since the round began; the gates run off it. */
  frame: number
  ball: Ball
  /** Where the ball was last struck from, which is where water returns it. */
  lastStruck: Point
  /** Strokes, penalties included, on the current hole by the current player. */
  strokes: number
  phase: Phase
}

export type GameEvent =
  | { kind: 'holed'; player: number; score: number; hole: number }
  | { kind: 'water'; player: number }
  | { kind: 'pickup'; player: number; hole: number }
  | { kind: 'nudged'; player: number }
  | { kind: 'stopped'; player: number }
  | { kind: 'hole-end'; hole: number }
  | { kind: 'over' }

export function holeOf(game: Game): Hole {
  return HOLES[game.holes[game.hole]]
}

/** The seat whose turn it is. */
export function currentPlayer(game: Game): number {
  return game.order[game.turn]
}

function atTee(game: Game): Game {
  const tee = holeOf(game).tee
  return {
    ...game,
    ball: { x: tee.x, y: tee.y, vx: 0, vy: 0 },
    lastStruck: tee,
    strokes: 0,
    phase: 'aim',
  }
}

export interface NewGameOptions {
  players: number
  holes: readonly number[]
  /** The order for the first hole, drawn during setup. Seat order if omitted. */
  order?: readonly number[]
  /** Where the gates start; only tests need anything but 0. */
  frame?: number
}

export function newGame(options: NewGameOptions): Game {
  const { players, holes } = options
  return atTee({
    players,
    holes,
    hole: 0,
    scores: Array.from({ length: players }, () => holes.map(() => null)),
    order: options.order ?? Array.from({ length: players }, (_, i) => i),
    turn: 0,
    frame: options.frame ?? 0,
    ball: { x: 0, y: 0, vx: 0, vy: 0 },
    lastStruck: { x: 0, y: 0 },
    strokes: 0,
    phase: 'aim',
  })
}

/** A uniformly random order of the seats, for the first hole. */
export function drawOrder(players: number, rng: () => number): number[] {
  const order = Array.from({ length: players }, (_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

/**
 * Strikes the ball. Only a ball completely at rest can be struck; otherwise
 * the same game comes back unchanged.
 */
export function strike(game: Game, angle: number, power: number): Game {
  if (game.phase !== 'aim') return game
  return {
    ...game,
    ball: launch(game.ball, angle, power),
    lastStruck: { x: game.ball.x, y: game.ball.y },
    strokes: game.strokes + 1,
    phase: 'rolling',
  }
}

/**
 * The order for the next hole: lowest score on the hole just played first,
 * ties keeping the order they played it in.
 */
export function honourOrder(
  order: readonly number[],
  scoreOf: (player: number) => number,
): number[] {
  return order
    .map((player, index) => ({ player, index }))
    .sort((a, b) => scoreOf(a.player) - scoreOf(b.player) || a.index - b.index)
    .map((e) => e.player)
}

/** Records `score` for the current player and moves play on. */
function finishTurn(game: Game, score: number, events: GameEvent[]): Game {
  const player = currentPlayer(game)
  const scores = game.scores.map((row, p) =>
    p === player ? row.map((s, h) => (h === game.hole ? score : s)) : row,
  )
  const next = { ...game, scores }
  if (game.turn + 1 < game.order.length) {
    return atTee({ ...next, turn: game.turn + 1 })
  }
  events.push({ kind: 'hole-end', hole: game.hole })
  if (game.hole + 1 >= game.holes.length) {
    events.push({ kind: 'over' })
    return { ...next, phase: 'over' }
  }
  return atTee({
    ...next,
    order: honourOrder(game.order, (p) => scores[p][game.hole] ?? 0),
    hole: game.hole + 1,
    turn: 0,
  })
}

/**
 * Advances the round by one fixed frame. The frame count -- and so the
 * gates -- moves on whatever the ball is doing; the ball moves only while it
 * rolls. Returns the new game and what happened during the frame.
 */
export function step(game: Game): { game: Game; events: GameEvent[] } {
  const events: GameEvent[] = []
  if (game.phase !== 'rolling') {
    return { game: { ...game, frame: game.frame + 1 }, events }
  }
  const hole = holeOf(game)
  const player = currentPlayer(game)
  const { ball, outcome } = rollFrame(hole, game.ball, game.frame)
  let next: Game = { ...game, ball, frame: game.frame + 1 }

  if (outcome === 'holed') {
    events.push({ kind: 'holed', player, score: game.strokes, hole: game.hole })
    next = finishTurn(next, game.strokes, events)
  } else if (outcome === 'water') {
    // One penalty stroke, and the ball goes back where it was struck. A
    // penalty that reaches the limit ends the hole at 7 -- never 8.
    const strokes = game.strokes + 1
    events.push({ kind: 'water', player })
    const back = game.lastStruck
    next = {
      ...next,
      strokes,
      ball: { x: back.x, y: back.y, vx: 0, vy: 0 },
      phase: 'aim',
    }
    if (strokes >= MAX_STROKES) {
      events.push({ kind: 'pickup', player, hole: game.hole })
      next = finishTurn(next, PICKUP_SCORE, events)
    }
  } else if (outcome === 'stopped') {
    const settled = settle(hole, ball)
    if (settled.moved) events.push({ kind: 'nudged', player })
    next = { ...next, ball: settled.ball, phase: 'aim' }
    if (game.strokes >= MAX_STROKES) {
      events.push({ kind: 'pickup', player, hole: game.hole })
      next = finishTurn(next, PICKUP_SCORE, events)
    } else {
      events.push({ kind: 'stopped', player })
    }
  }
  return { game: next, events }
}

/** The sum of a player's finished holes. */
export function totalOf(game: Game, player: number): number {
  return game.scores[player].reduce<number>((sum, s) => sum + (s ?? 0), 0)
}

/** Par for the holes a player has finished, to compare their total with. */
export function parPlayed(game: Game, player: number): number {
  return parOf(game.holes.filter((_, h) => game.scores[player][h] !== null))
}

export interface Result {
  totals: number[]
  /** Every player on the lowest total: one winner, or a shared win. */
  winners: number[]
}

export function results(game: Game): Result {
  const totals = Array.from({ length: game.players }, (_, p) =>
    totalOf(game, p),
  )
  const best = Math.min(...totals)
  return {
    totals,
    winners: totals.flatMap((t, p) => (t === best ? [p] : [])),
  }
}
