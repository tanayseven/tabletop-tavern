import type { NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseMove, DIFFICULTIES } from './ai'
import type { Colour } from './colours'
import { HOLE_COUNT, newGame, play, type Game, type Side } from './game'

/**
 * Chinese Checkers as the host runs it online: two players, because the rules
 * are the two-sided race from one point of the star to the point opposite.
 *
 * Seats follow the order players sat in: the first seat starts at the bottom
 * point and the second at the top, so the board never turns round, as at one
 * device. The host's device flips the coin; whoever it picks chooses a colour
 * and moves first. Every round after that starts the same way, as Play Again
 * does locally.
 */

export const SIDES: readonly [Side, Side] = ['bottom', 'top']

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a colour and move first. */
  tossWinner: number
  /** Each player's colour, once the toss winner has chosen. */
  colours: readonly [Colour, Colour] | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'colour'; colour: Colour }
  | { type: 'move'; from: number; to: number }
  | { type: 'again' }

const isHole = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) < HOLE_COUNT

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'colour' && (a.colour === 'X' || a.colour === 'O')) {
    return { type: 'colour', colour: a.colour }
  }
  if (a.type === 'move' && isHole(a.from) && isHole(a.to)) {
    return { type: 'move', from: a.from, to: a.to }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player whose pegs started on `side`. */
export const playerOn = (side: Side): number => (side === 'bottom' ? 0 : 1)

/** The colour `side`'s pegs wear, once colours are chosen. */
export function colourOn(state: OnlineState, side: Side): Colour {
  return state.colours?.[playerOn(side)] ?? (side === 'bottom' ? 'X' : 'O')
}

export function isOver(state: OnlineState): boolean {
  return state.game.status.kind !== 'in-progress'
}

const otherColour = (colour: Colour): Colour => (colour === 'X' ? 'O' : 'X')

export const chineseCheckers: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },

  init(_players: number, rng: Rng): OnlineState {
    return {
      game: newGame(),
      tossWinner: rng() < 0.5 ? 0 : 1,
      colours: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.colours) return [state.tossWinner]
    // Either player may start the next round.
    if (isOver(state)) return [0, 1]
    return [playerOn(state.game.turn)]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'colour') {
      if (state.colours || player !== state.tossWinner) return null
      const colours: [Colour, Colour] =
        player === 0
          ? [action.colour, otherColour(action.colour)]
          : [otherColour(action.colour), action.colour]
      return { ...state, colours, game: newGame(SIDES[player]) }
    }

    if (!state.colours) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return { ...state, game: newGame(state.game.startingSide) }
    }

    if (playerOn(state.game.turn) !== player) return null
    const game = play(state.game, action)
    if (game === state.game) return null

    let { wins, draws } = state
    if (game.status.kind === 'won') {
      const winner = playerOn(game.status.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (game.status.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden in Chinese Checkers.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.colours) {
        return { type: 'colour', colour: rng() < 0.5 ? 'X' : 'O' }
      }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      const { from, to } = chooseMove(state.game, difficulty, rng)
      return { type: 'move', from, to }
    },
  },
}
