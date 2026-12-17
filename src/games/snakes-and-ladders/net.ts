import type { NetGame, OptionValues } from '../../lib/net/protocol'
import type { Difficulty, Rng } from '../shared/difficulty'
import { chooseDie, LEVELS, type Level } from './ai'
import {
  choose,
  MAX_SEATS,
  MIN_SEATS,
  newGame,
  roll,
  rollDice,
  winner,
  type Game,
  type Overshoot,
  type Rules,
} from './game'
import { LAYOUT_OPTIONS, newSeed, type LayoutId } from './layouts'
import { plainOptions, rulesFor } from './seats'

/**
 * Snakes and Ladders as the host runs it online. Two to four players race in
 * the order they sat down, player 0 first, exactly as the local game's seats.
 * The host's device rolls every die, and nothing is hidden: everyone sees the
 * board, every token and every roll.
 *
 * The board and the house rules are the lobby's options, the same choices the
 * local rules screen offers. A Random board takes a fresh seed from the host
 * each game, so Play Again deals a new board too.
 */

export interface OnlineState {
  rules: Rules
  /** Which board, and the seed behind it when it is Random. */
  layout: LayoutId
  seed: number
  game: Game
  /** Wins per player, for as long as the room keeps playing. */
  wins: readonly number[]
}

export type Action =
  { type: 'roll' } | { type: 'choose'; die: 0 | 1 } | { type: 'again' }

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  if (a.type === 'roll' || a.type === 'again') return { type: a.type }
  if (a.type === 'choose' && (a.die === 0 || a.die === 1)) {
    return { type: 'choose', die: a.die }
  }
  return null
}

const YES_NO = [
  { id: 'no', label: 'No' },
  { id: 'yes', label: 'Yes' },
] as const

export const OPTIONS = [
  {
    id: 'layout',
    label: 'Board',
    choices: LAYOUT_OPTIONS.map(({ id, label }) => ({ id, label })),
  },
  {
    id: 'dice',
    label: 'Dice',
    choices: [
      { id: 'one', label: 'Roll one die' },
      { id: 'choose', label: 'Roll two, choose one' },
    ],
  },
  {
    id: 'overshoot',
    label: 'Past 100',
    choices: [
      { id: 'bounce', label: 'Bounce back' },
      { id: 'stay', label: 'Stay put' },
    ],
  },
  { id: 'sixAgain', label: 'Six rolls again', choices: YES_NO },
  {
    id: 'sendBack',
    label: 'Landing on a token sends it home',
    choices: YES_NO,
  },
  { id: 'playOn', label: 'Play on for every place', choices: YES_NO },
] as const

function isLayout(id: string | undefined): id is LayoutId {
  return LAYOUT_OPTIONS.some((option) => option.id === id)
}

/** The local game's rules, from the lobby's choices. */
export function rulesFrom(
  values: OptionValues,
  seed: number,
): { rules: Rules; layout: LayoutId } {
  const layout = isLayout(values.layout) ? values.layout : 'classic'
  const overshoot: Overshoot = values.overshoot === 'stay' ? 'stay' : 'bounce'
  const rules = rulesFor({
    ...plainOptions(seed),
    layout,
    overshoot,
    chooseDie: values.dice === 'choose',
    sixAgain: values.sixAgain === 'yes',
    sendBack: values.sendBack === 'yes',
    playOn: values.playOn === 'yes',
  })
  return { rules, layout }
}

/** A Random board is new every game; a named one never changes. */
function fresh(state: OnlineState, rng: Rng): OnlineState {
  if (state.layout !== 'random') {
    return { ...state, game: newGame(state.game.positions.length) }
  }
  const seed = newSeed(rng)
  const rules = rulesFor({
    ...plainOptions(seed),
    layout: 'random',
    overshoot: state.rules.overshoot,
    chooseDie: state.rules.chooseDie,
    sixAgain: state.rules.sixAgain,
    sendBack: state.rules.sendBack,
    playOn: state.rules.playOn,
  })
  return {
    ...state,
    rules,
    seed,
    game: newGame(state.game.positions.length),
  }
}

/** The lobby offers every shared level; this game has three. */
function level(difficulty: Difficulty): Level {
  return difficulty === 'very-easy' ? 'easy' : difficulty
}

export const snakesAndLadders: NetGame<OnlineState, OnlineState> = {
  seats: { min: MIN_SEATS, max: MAX_SEATS },
  options: OPTIONS,

  init(players, rng, values) {
    const seed = newSeed(rng)
    const { rules, layout } = rulesFrom(values, seed)
    return {
      rules,
      layout,
      seed,
      game: newGame(players),
      wins: Array<number>(players).fill(0),
    }
  },

  toAct(state) {
    // Anyone at the table may start the next game.
    if (state.game.over) return state.game.positions.map((_, p) => p)
    return [state.game.turn]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null
    const { game, rules } = state

    if (action.type === 'again') {
      return game.over ? fresh(state, rng) : null
    }
    if (game.over || player !== game.turn) return null

    let next: Game
    if (action.type === 'roll') {
      if (game.pending) return null
      next = roll(game, rules, rollDice(rules, rng))
    } else {
      if (!game.pending) return null
      next = choose(game, rules, action.die)
    }
    if (next === game) return null

    if (!next.over) return { ...state, game: next }
    const wins = [...state.wins]
    const first = winner(next)
    if (first !== null) wins[first] += 1
    return { ...state, game: next, wins }
  },

  // Nothing is hidden in Snakes and Ladders.
  view: (state) => state,

  computer: {
    difficulties: LEVELS,
    choose(state, player, difficulty, rng) {
      const { game, rules } = state
      // Starting the next game is the people's call, not the computer's.
      if (game.over) return null
      if (!game.pending) return { type: 'roll' }
      return {
        type: 'choose',
        die: chooseDie(
          rules,
          game.positions[player],
          game.pending,
          level(difficulty),
          rng,
        ),
      }
    },
  },
}
