import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseShot, DIFFICULTIES } from './ai'
import {
  CELL_COUNT,
  isLegalFleet,
  randomFleet,
  SHIP_TYPES,
  type Fleet,
  type Ship,
  type ShipKind,
} from './fleet'
import {
  fire,
  isOver,
  newGame,
  opponent,
  type Game,
  type Mark,
  type Seat,
  type Shot,
} from './game'

/**
 * Sea Battle as the host runs it online. Players 0 and 1 are the two seats.
 *
 * Both players place their fleets at the same time, each on their own device,
 * and the battle starts once both are ready. The host's device flips the coin
 * for who fires first. Each fleet stays on the host until the game ends: a
 * view carries your own fleet and only the public record of the shots, which
 * is all either side would know at a real table.
 */

export interface OnlineState {
  /** Each player's fleet once they've pressed Ready. */
  fleets: readonly [Fleet | null, Fleet | null]
  /** The player the coin picked to fire first. */
  first: Seat
  /** The battle, once both fleets are in. */
  game: Game | null
  wins: readonly [number, number]
}

export type Action =
  | { type: 'fleet'; ships: Fleet }
  | { type: 'fire'; cell: number }
  | { type: 'again' }

/** What one player (or a watcher) may see. */
export interface SeaBattleView {
  phase: 'place' | 'battle'
  /** Which players have placed their fleet. */
  ready: readonly [boolean, boolean]
  first: Seat
  turn: Seat
  winner: Seat | null
  /** Each player's own sea as the other side has shot at it. Public. */
  marks: readonly [readonly Mark[], readonly Mark[]]
  lastShot: Shot | null
  /** Your fleet; `null` for a watcher or before you've placed it. */
  fleet: Fleet | null
  /** Both fleets, only once the game is over. */
  revealed: readonly [Fleet, Fleet] | null
  wins: readonly [number, number]
}

const EMPTY_MARKS: readonly Mark[] = Array<Mark>(CELL_COUNT).fill('untried')

function parseShip(value: unknown): Ship | null {
  if (!value || typeof value !== 'object') return null
  const ship = value as Record<string, unknown>
  if (typeof ship.kind !== 'string' || !Object.hasOwn(SHIP_TYPES, ship.kind)) {
    return null
  }
  if (
    !Array.isArray(ship.cells) ||
    !ship.cells.every(
      (c) =>
        Number.isInteger(c) && (c as number) >= 0 && (c as number) < CELL_COUNT,
    )
  ) {
    return null
  }
  return { kind: ship.kind as ShipKind, cells: [...(ship.cells as number[])] }
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'fleet') {
    if (!Array.isArray(a.ships)) return null
    const ships = a.ships.map(parseShip)
    if (ships.some((s) => s === null)) return null
    const fleet = ships as Ship[]
    return isLegalFleet(fleet) ? { type: 'fleet', ships: fleet } : null
  }
  if (
    a.type === 'fire' &&
    Number.isInteger(a.cell) &&
    (a.cell as number) >= 0 &&
    (a.cell as number) < CELL_COUNT
  ) {
    return { type: 'fire', cell: a.cell as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

function fresh(rng: Rng, wins: readonly [number, number]): OnlineState {
  return {
    fleets: [null, null],
    first: rng() < 0.5 ? 0 : 1,
    game: null,
    wins,
  }
}

export const seaBattle: NetGame<OnlineState, SeaBattleView> = {
  seats: { min: 2, max: 2 },

  init(_players, rng) {
    return fresh(rng, [0, 0])
  },

  toAct(state) {
    if (!state.game) {
      return ([0, 1] as const).filter((seat) => state.fleets[seat] === null)
    }
    // Either player may start the next game.
    if (isOver(state.game)) return [0, 1]
    return [state.game.turn]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action || (player !== 0 && player !== 1)) return null
    const seat = player as Seat

    if (action.type === 'fleet') {
      if (state.game || state.fleets[seat]) return null
      const fleets: [Fleet | null, Fleet | null] = [...state.fleets]
      fleets[seat] = action.ships
      const [one, two] = fleets
      return {
        ...state,
        fleets,
        game: one && two ? newGame([one, two], state.first) : null,
      }
    }

    if (!state.game) return null

    if (action.type === 'again') {
      if (!isOver(state.game)) return null
      return fresh(rng, state.wins)
    }

    if (state.game.turn !== seat) return null
    const game = fire(state.game, action.cell)
    if (game === state.game) return null
    const wins: [number, number] = [...state.wins]
    if (game.winner !== null) wins[game.winner] += 1
    return { ...state, game, wins }
  },

  view(state, player) {
    const { game } = state
    const seat = player === 0 || player === 1 ? (player as Seat) : null
    const over = game !== null && isOver(game)
    return {
      phase: game ? 'battle' : 'place',
      ready: [state.fleets[0] !== null, state.fleets[1] !== null],
      first: state.first,
      turn: game?.turn ?? state.first,
      winner: game?.winner ?? null,
      marks: game ? game.marks : [EMPTY_MARKS, EMPTY_MARKS],
      lastShot: game?.lastShot ?? null,
      fleet: seat === null ? null : state.fleets[seat],
      revealed: over ? game.fleets : null,
      wins: state.wins,
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty, rng) {
      if (!state.game) return { type: 'fleet', ships: randomFleet(rng) }
      // Starting the next game is the people's call.
      if (isOver(state.game)) return null
      const target = state.game.marks[opponent(player as Seat)]
      return { type: 'fire', cell: chooseShot(target, difficulty, rng) }
    },
  },
}
