import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseShot, DIFFICULTIES } from './ai'
import {
  callPocket,
  canPlace,
  canShoot,
  mustCall,
  newRack,
  other,
  placeCue,
  resolve,
  type Game,
  type Seat,
} from './game'
import { POCKETS, runToRest, strike, unit, type Ball, type Vec } from './table'

/**
 * Eight-ball as the host runs it online. Players 0 and 1 are the two seats,
 * and the same rules and movement run as at one device.
 *
 * A shot is everything the shooter decides before striking: where the cue
 * ball goes when they have it in hand, the pocket called for the 8, the aim
 * and the power. The movement is deterministic, so each shot is recorded with
 * the table it started from; every screen replays it locally to animate it,
 * then shows the host's result.
 *
 * The host's device picks who breaks the first rack. Each rack after that,
 * the break passes to the other side, as Play Again does locally.
 */

export interface ShotRecord {
  seq: number
  player: Seat
  /** The balls as they stood when struck, cue ball placed. */
  balls: readonly Ball[]
  aim: Vec
  power: number
}

export interface PoolState {
  game: Game
  /** Racks won, by seat. */
  wins: readonly [number, number]
  /** Bumped on every shot; the latest shot's record carries it. */
  seq: number
  /** The most recent shots, oldest first. */
  shots: readonly ShotRecord[]
}

/** How many past shots a view carries, so a burst of turns still animates. */
export const SHOT_HISTORY = 10

export interface ShotAction {
  type: 'shot'
  /** Where to put the cue ball, with ball in hand; otherwise absent or null. */
  place?: Vec | null
  /** The pocket called for the 8, when the shooter is on it. */
  call?: number | null
  aim: Vec
  /** 1 to 100, as the power control gives it. */
  power: number
}

export type Action = ShotAction | { type: 'again' }

const finite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)

function point(v: unknown): Vec | null {
  if (!v || typeof v !== 'object') return null
  const p = v as Record<string, unknown>
  return finite(p.x) && finite(p.y) ? { x: p.x, y: p.y } : null
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'again') return { type: 'again' }
  if (a.type !== 'shot') return null

  const aim = point(a.aim)
  if (!aim || aim.x * aim.x + aim.y * aim.y < 1e-12) return null
  if (!finite(a.power) || a.power < 1 || a.power > 100) return null

  let place: Vec | null = null
  if (a.place !== undefined && a.place !== null) {
    place = point(a.place)
    if (!place) return null
  }
  let call: number | null = null
  if (a.call !== undefined && a.call !== null) {
    if (
      !Number.isInteger(a.call) ||
      (a.call as number) < 0 ||
      (a.call as number) >= POCKETS.length
    ) {
      return null
    }
    call = a.call as number
  }
  return { type: 'shot', place, call, aim: unit(aim.x, aim.y), power: a.power }
}

export function isOver(state: PoolState): boolean {
  return state.game.over !== null
}

/**
 * The table ready to strike: the cue ball placed and the 8's pocket called,
 * or `null` if the shot isn't allowed from this position.
 */
export function ready(game: Game, shot: ShotAction): Game | null {
  let next = game
  if (shot.place) {
    if (!canPlace(game, shot.place.x, shot.place.y)) return null
    next = placeCue(game, shot.place.x, shot.place.y)
  }
  if (shot.call !== null && shot.call !== undefined) {
    if (!mustCall(next)) return null
    next = callPocket(next, shot.call)
  }
  return canShoot(next) ? next : null
}

export const eightBallPool: NetGame<PoolState, PoolState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): PoolState {
    const breaker: Seat = rng() < 0.5 ? 0 : 1
    return {
      game: newRack(breaker, rng),
      wins: [0, 0],
      seq: 0,
      shots: [],
    }
  },

  toAct(state) {
    // Either player may start the next rack.
    if (isOver(state)) return [0, 1]
    return [state.game.turn]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return {
        ...state,
        game: newRack(other(state.game.breaker), rng),
      }
    }

    if (isOver(state) || player !== state.game.turn) return null
    const table = ready(state.game, action)
    if (!table) return null

    const game = resolve(
      table,
      runToRest(strike(table.balls, action.aim, action.power)),
      rng,
    )
    let wins = state.wins
    if (game.over) {
      const w = game.over.winner
      wins = w === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    }
    const seq = state.seq + 1
    const record: ShotRecord = {
      seq,
      player: player as Seat,
      balls: table.balls,
      aim: action.aim,
      power: action.power,
    }
    return {
      game,
      wins,
      seq,
      shots: [...state.shots, record].slice(-SHOT_HISTORY),
    }
  },

  // Nothing is hidden in pool.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      // Starting the next rack is the people's call, not the computer's.
      if (isOver(state)) return null
      const plan = chooseShot(state.game, difficulty, rng)
      // The planner only ever proposes spots it has checked, but a refused
      // shot would stall the game, so anything doubtful is left out.
      const place =
        plan.place && canPlace(state.game, plan.place.x, plan.place.y)
          ? plan.place
          : null
      const placed = place ? placeCue(state.game, place.x, place.y) : state.game
      const call = mustCall(placed) ? (plan.call ?? 0) : null
      const power = Math.max(1, Math.min(100, plan.power))
      return { type: 'shot', place, call, aim: plan.aim, power }
    },
  },
}
