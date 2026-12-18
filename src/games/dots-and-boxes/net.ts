import type { GameOption, NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseLine, DIFFICULTIES } from './ai'
import { BOARD_SIZES, DEFAULT_SIZE } from './flow'
import {
  draw,
  emptyGame,
  other,
  status,
  type BoardSize,
  type Game,
  type Player,
} from './game'

/**
 * Dots and Boxes as the host runs it online. Players 0 and 1 are the two
 * seats.
 *
 * The setup flow is the same as at one device, except the host's device flips
 * the coin: whoever it picks chooses a mark, and that mark draws first. The
 * board size is a lobby option. Completing a box keeps the turn, exactly as
 * the rules module says. Every round after the first starts with the same mark,
 * as Play Again does locally.
 */

export interface OnlineState {
  game: Game
  /** The player the coin picked to choose a mark. */
  tossWinner: number
  /** Each player's mark, once the toss winner has chosen. */
  marks: readonly [Player, Player] | null
  wins: readonly [number, number]
  draws: number
}

export type Action =
  | { type: 'mark'; mark: Player }
  | { type: 'draw'; line: number }
  | { type: 'again' }

/** The default first, as the lobby expects. */
const SIZE_CHOICES = [
  ...BOARD_SIZES.filter((o) => o.size === DEFAULT_SIZE),
  ...BOARD_SIZES.filter((o) => o.size !== DEFAULT_SIZE),
]

export const OPTIONS: readonly GameOption[] = [
  {
    id: 'size',
    label: 'Board size',
    choices: SIZE_CHOICES.map((o) => ({ id: String(o.size), label: o.label })),
  },
]

function sizeFrom(value: string | undefined): BoardSize {
  const found = BOARD_SIZES.find((o) => String(o.size) === value)
  return found ? found.size : DEFAULT_SIZE
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'mark' && (a.mark === 'X' || a.mark === 'O')) {
    return { type: 'mark', mark: a.mark }
  }
  if (a.type === 'draw' && Number.isInteger(a.line)) {
    return { type: 'draw', line: a.line as number }
  }
  if (a.type === 'again') return { type: 'again' }
  return null
}

/** The player holding `mark`. */
export function playerWith(state: OnlineState, mark: Player): number {
  return state.marks?.[0] === mark ? 0 : 1
}

export function isOver(state: OnlineState): boolean {
  return status(state.game).kind !== 'in-progress'
}

export const dotsAndBoxes: NetGame<OnlineState, OnlineState> = {
  seats: { min: 2, max: 2 },
  options: OPTIONS,

  init(_players: number, rng: Rng, options): OnlineState {
    return {
      game: emptyGame(sizeFrom(options.size)),
      tossWinner: rng() < 0.5 ? 0 : 1,
      marks: null,
      wins: [0, 0],
      draws: 0,
    }
  },

  toAct(state) {
    if (!state.marks) return [state.tossWinner]
    // Either player may start the next round.
    if (isOver(state)) return [0, 1]
    return [playerWith(state, state.game.turn)]
  },

  apply(state, player, raw) {
    const action = parse(raw)
    if (!action) return null

    if (action.type === 'mark') {
      if (state.marks || player !== state.tossWinner) return null
      const marks: [Player, Player] =
        player === 0
          ? [action.mark, other(action.mark)]
          : [other(action.mark), action.mark]
      return { ...state, marks, game: emptyGame(state.game.size, action.mark) }
    }

    if (!state.marks) return null

    if (action.type === 'again') {
      if (!isOver(state)) return null
      return {
        ...state,
        game: emptyGame(state.game.size, state.game.startingPlayer),
      }
    }

    if (isOver(state)) return null
    if (playerWith(state, state.game.turn) !== player) return null
    const game = draw(state.game, action.line)
    if (game === state.game) return null

    const result = status(game)
    let { wins, draws } = state
    if (result.kind === 'won') {
      const winner = playerWith(state, result.winner)
      wins = winner === 0 ? [wins[0] + 1, wins[1]] : [wins[0], wins[1] + 1]
    } else if (result.kind === 'draw') {
      draws += 1
    }
    return { ...state, game, wins, draws }
  },

  // Nothing is hidden in Dots and Boxes.
  view: (state) => state,

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      if (!state.marks) return { type: 'mark', mark: rng() < 0.5 ? 'X' : 'O' }
      // Starting the next round is the people's call, not the computer's.
      if (isOver(state)) return null
      return { type: 'draw', line: chooseLine(state.game, difficulty, rng) }
    },
  },
}
