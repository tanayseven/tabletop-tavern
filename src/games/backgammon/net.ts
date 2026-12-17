import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { choosePlay, DIFFICULTIES } from './ai'
import {
  BAR,
  move,
  moveStep,
  newGame,
  openingRoll,
  other,
  rollDice,
  rollDie,
  undo,
  type Game,
  type Side,
} from './game'

/**
 * Backgammon as the host runs it online. Players 0 and 1 are the two seats.
 *
 * The setup is the same as at one device, except the host's device flips the
 * coin: whoever it picks chooses Light or Dark. The colour carries no first
 * move; the opening roll decides that, and either player may throw it. After
 * that the side to move rolls, then moves one checker at a time, with Undo
 * for the steps of the turn so far. The host's device throws every die.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a side. */
  tossWinner: number
  /** Each player's side, once the toss winner has chosen. */
  sides: readonly [Side, Side] | null
  /** Points won so far, by side: 1, 2 or 3 a game. */
  points: Readonly<Record<Side, number>>
}

export type Action =
  | { type: 'side'; side: Side }
  | { type: 'roll' }
  | { type: 'move'; from: number; to: number; die?: number }
  | { type: 'undo' }
  | { type: 'again' }

const isIndex = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) <= BAR

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  switch (a.type) {
    case 'side':
      return a.side === 'light' || a.side === 'dark'
        ? { type: 'side', side: a.side }
        : null
    case 'roll':
    case 'undo':
    case 'again':
      return { type: a.type }
    case 'move': {
      if (!isIndex(a.from) || !isIndex(a.to)) return null
      if (a.die === undefined) return { type: 'move', from: a.from, to: a.to }
      if (!Number.isInteger(a.die) || (a.die as number) < 1) return null
      if ((a.die as number) > 6) return null
      return { type: 'move', from: a.from, to: a.to, die: a.die as number }
    }
    default:
      return null
  }
}

/** The player playing `side`. */
export function playerOf(state: OnlineState, side: Side): number {
  return state.sides?.[0] === side ? 0 : 1
}

/** The player whose turn it is, or null when either may act. */
export function moverOf(state: OnlineState): number | null {
  if (!state.sides) return state.tossWinner
  const { game } = state
  if (game.phase === 'opening' || game.phase === 'over') return null
  return game.turn === null ? null : playerOf(state, game.turn)
}

function score(state: OnlineState, game: Game): OnlineState {
  if (!game.result || state.game.result) return { ...state, game }
  const { winner, points } = game.result
  return {
    ...state,
    game,
    points: { ...state.points, [winner]: state.points[winner] + points },
  }
}

export const backgammon: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      sides: null,
      points: { light: 0, dark: 0 },
    }
  },

  toAct(state) {
    const mover = moverOf(state)
    return mover === null ? [0, 1] : [mover]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action || (player !== 0 && player !== 1)) return null

    if (action.type === 'side') {
      if (state.sides || player !== state.tossWinner) return null
      const sides: [Side, Side] =
        player === 0
          ? [action.side, other(action.side)]
          : [other(action.side), action.side]
      return { ...state, sides }
    }
    if (!state.sides) return null

    const { game } = state
    if (action.type === 'again') {
      if (game.phase !== 'over') return null
      return { ...state, game: newGame() }
    }

    // Either player may throw the opening roll; everything else is the mover's.
    if (game.phase === 'opening') {
      if (action.type !== 'roll') return null
      return { ...state, game: openingRoll(game, rollDie(rng), rollDie(rng)) }
    }
    if (moverOf(state) !== player) return null

    let next: Game
    if (action.type === 'roll') {
      if (game.phase !== 'roll') return null
      next = rollDice(game, [rollDie(rng), rollDie(rng)])
    } else if (action.type === 'undo') {
      next = undo(game)
    } else {
      next =
        action.die === undefined
          ? move(game, action.from, action.to)
          : moveStep(game, {
              from: action.from,
              to: action.to,
              die: action.die,
            })
    }
    if (next === game) return null
    return score(state, next)
  },

  // Nothing is hidden in Backgammon: the board and the dice are on the table.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, player, difficulty, rng) {
      if (!state.sides) {
        return { type: 'side', side: rng() < 0.5 ? 'light' : 'dark' }
      }
      const { game } = state
      // Starting the next game is the people's call, not the computer's.
      if (game.phase === 'over') return null
      if (game.phase === 'opening' || game.phase === 'roll') {
        return { type: 'roll' }
      }
      if (game.turn === null || moverOf(state) !== player) return null
      // One step at a time, so everyone watches the checkers move. Each step
      // is the first of the best whole play from where the turn now stands.
      const play = choosePlay(
        game.position,
        game.turn,
        game.dice,
        difficulty,
        rng,
      )
      if (!play) return null
      const { from, to, die } = play.steps[0]
      return { type: 'move', from, to, die }
    },
  },
}
