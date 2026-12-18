import type { GameOption, NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { acceptsMarking, chooseMove, DIFFICULTIES } from './ai'
import { other, SIZES, type Size, type Stone } from './board'
import {
  acceptScore,
  attempt,
  isRefusal,
  newGame,
  pass,
  resign,
  resume,
  toggleDead,
  tryPlace,
  type Game,
} from './game'

/**
 * Go as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The host picks the board size in the lobby. Then, as at one device, a coin
 * picks who chooses a colour (the host's device flips it), and Black moves
 * first whoever holds it. Play Again keeps the size and the colours.
 *
 * Once both players pass, play stops for marking the dead stones. Either
 * player may mark or unmark a group, or resume play; the game is scored only
 * when both have accepted the same marking, so any change of marking takes
 * back both acceptances. That is the one place this differs from one device,
 * where a single press of Accept stands for both players.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a colour. */
  tossWinner: number
  /** Each player's colour, once the toss winner has chosen. */
  sides: readonly [Stone, Stone] | null
  /** While marking: which players have accepted the marking as it stands. */
  accepted: readonly [boolean, boolean]
}

/**
 * The game as it crosses the network. The rules keep their history and
 * markings in Sets, which JSON can't carry, so the dead stones travel as a
 * list and the history stays on the host: a guest is told instead which
 * empty points a stone may not go on because the board would repeat.
 */
export interface WireGame extends Omit<Game, 'history' | 'dead' | 'suggested'> {
  dead: number[]
  /** Empty points the player to move can't take, as that would repeat a position. */
  repeats: number[]
}

export type OnlineView = Omit<OnlineState, 'game'> & { game: WireGame }

export type Action =
  | { type: 'side'; side: Stone }
  | { type: 'place'; point: number }
  | { type: 'pass' }
  | { type: 'resign' }
  | { type: 'mark'; point: number }
  | { type: 'accept' }
  | { type: 'resume' }
  | { type: 'again' }

export const OPTIONS: readonly GameOption[] = [
  {
    id: 'size',
    label: 'Board size',
    choices: SIZES.map((size) => ({
      id: String(size),
      label: `${size} × ${size}`,
    })),
  },
]

const NOBODY: readonly [boolean, boolean] = [false, false]

function parse(action: unknown, size: number): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  const isPoint = (value: unknown): value is number =>
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) < size * size
  switch (a.type) {
    case 'side':
      return a.side === 'black' || a.side === 'white'
        ? { type: 'side', side: a.side }
        : null
    case 'place':
    case 'mark':
      return isPoint(a.point) ? { type: a.type, point: a.point } : null
    case 'pass':
    case 'resign':
    case 'accept':
    case 'resume':
    case 'again':
      return { type: a.type }
    default:
      return null
  }
}

/** The player holding `stone`. */
export function playerWith(
  state: { sides: OnlineState['sides'] },
  stone: Stone,
): number {
  return state.sides?.[0] === stone ? 0 : 1
}

/** Empty points where a stone would be legal but for repeating a position. */
function repeats(game: Game): number[] {
  if (game.phase !== 'play') return []
  const out: number[] = []
  for (let i = 0; i < game.points.length; i++) {
    if (game.points[i] === null && tryPlace(game, i) === 'repeat') out.push(i)
  }
  return out
}

/**
 * A game the rules can draw and judge again, from one that crossed the
 * network. Its history is empty, so a guest asks the view's `repeats` rather
 * than the rules whether a point would repeat the board.
 */
export function revive(wire: WireGame): Game {
  return {
    ...wire,
    history: new Set(),
    dead: new Set(wire.dead),
    suggested: new Set(),
  }
}

export const go: NetGame<OnlineState, OnlineView> = {
  seats: { min: 2, max: 2 },
  options: OPTIONS,

  init(_players: number, rng: Rng, options): OnlineState {
    const size = (SIZES.find((s) => String(s) === options.size) ??
      SIZES[0]) as Size
    return {
      game: newGame(size),
      tossWinner: rng() < 0.5 ? 0 : 1,
      sides: null,
      accepted: NOBODY,
    }
  },

  toAct(state) {
    if (!state.sides) return [state.tossWinner]
    // Both may act while marking, and either may start the next game.
    if (state.game.phase !== 'play') return [0, 1]
    return [playerWith(state, state.game.turn)]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw, state.game.size)
    if (!action) return null
    const { game } = state

    if (action.type === 'side') {
      if (state.sides || player !== state.tossWinner) return null
      const sides: [Stone, Stone] =
        player === 0
          ? [action.side, other(action.side)]
          : [other(action.side), action.side]
      return { ...state, sides }
    }

    if (!state.sides) return null

    switch (game.phase) {
      case 'over':
        if (action.type !== 'again') return null
        return { ...state, game: newGame(game.size), accepted: NOBODY }

      case 'marking':
        switch (action.type) {
          case 'mark': {
            const next = toggleDead(game, action.point)
            if (next === game) return null
            return { ...state, game: next, accepted: NOBODY }
          }
          case 'accept': {
            if (state.accepted[player]) return null
            const accepted: [boolean, boolean] = [...state.accepted]
            accepted[player] = true
            if (accepted[0] && accepted[1]) {
              return { ...state, game: acceptScore(game), accepted: NOBODY }
            }
            return { ...state, accepted }
          }
          case 'resume':
            return { ...state, game: resume(game), accepted: NOBODY }
          default:
            return null
        }

      case 'play': {
        if (playerWith(state, game.turn) !== player) return null
        switch (action.type) {
          case 'place': {
            const next = attempt(game, action.point)
            return isRefusal(next) ? null : { ...state, game: next }
          }
          case 'pass':
            return { ...state, game: pass(game, rng) }
          case 'resign':
            return { ...state, game: resign(game) }
          default:
            return null
        }
      }
    }
  },

  // Nothing is hidden in Go.
  view(state) {
    const { game } = state
    return {
      ...state,
      game: {
        size: game.size,
        points: game.points,
        turn: game.turn,
        captures: game.captures,
        passes: game.passes,
        moves: game.moves,
        last: game.last,
        phase: game.phase,
        result: game.result,
        dead: [...game.dead],
        repeats: repeats(game),
      },
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'black' : 'white' }
      }
      const { game } = state
      if (game.phase === 'marking') {
        // As at one device: it accepts a marking it agrees with, and
        // otherwise plays on rather than argue stone by stone.
        if (state.accepted[player]) return null
        return acceptsMarking(game, state.sides[player])
          ? { type: 'accept' }
          : { type: 'resume' }
      }
      // Starting the next game is the people's call, not the computer's.
      if (game.phase === 'over') return null
      const choice = chooseMove(game, difficulty, rng)
      return choice === 'pass'
        ? { type: 'pass' }
        : { type: 'place', point: choice }
    },
  },
}
