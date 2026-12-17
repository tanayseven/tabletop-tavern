import type { Rng } from '../../games/shared/difficulty'
import type { GameOption, NetGame, OptionValues } from './protocol'

/**
 * Online play for one-player games (puzzles and solitaires), in two modes the
 * host picks in the lobby:
 *
 * - **Race**: every player gets the same puzzle or deal on a board of their
 *   own; first to finish wins. Each board has its own random stream from one
 *   shared seed, so a game that draws randomness while playing (new tiles, a
 *   safe first click) does the same for everyone who plays the same moves.
 * - **Co-op**: one shared board that every player may act on.
 *
 * A game supplies its one-player rules as SoloRules; `soloNetGame` turns them
 * into a NetGame. Its online screen draws `SoloView.board` and the standings
 * (see SoloStandings.svelte).
 */

export interface SoloRules<S, B = S> {
  /** Extra lobby choices, such as difficulty, shown after the mode. */
  options?: readonly GameOption[]
  /** A fresh puzzle or deal. Called once per board, each with the same seed. */
  init(rng: Rng, options: OptionValues): S
  /** Validates `action` (unchecked input) and applies it, or returns null. */
  apply(state: S, action: unknown, rng: Rng): S | null
  /** How far along a board is, from 0 to 1, for the standings. */
  progress(state: S): number
  /** Whether the board is over, and how. */
  finished(state: S): 'won' | 'lost' | null
  /** What a player may see of a board. Defaults to all of it. */
  view?(state: S): B
}

export type SoloMode = 'race' | 'coop'

export const MODE_OPTION: GameOption = {
  id: 'mode',
  label: 'Mode',
  choices: [
    { id: 'race', label: 'Race: same puzzle each, first to finish wins' },
    { id: 'coop', label: 'Co-op: one board, solved together' },
  ],
}

export interface Standing {
  player: number
  progress: number
  result: 'won' | 'lost' | null
  /** Finishing place among those who won (1 is first), or null. */
  place: number | null
}

export interface SoloView<B> {
  mode: SoloMode
  /**
   * Your board in a race, the shared board in co-op. A watcher sees the
   * leader's board in a race.
   */
  board: B
  /** Whose board `board` is, in a race; null in co-op. */
  boardOf: number | null
  standings: Standing[]
  /** Everyone has finished (race), or the shared board is over (co-op). */
  over: boolean
}

interface SoloState<S> {
  mode: SoloMode
  boards: S[]
  /** One random stream per board, all from the same seed. Host-only. */
  rngs: Rng[]
  /** Players who have won, in the order they finished. */
  winners: number[]
}

/** mulberry32: small, fast, and the same sequence for the same seed. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function soloNetGame<S, B = S>(
  rules: SoloRules<S, B>,
  seats = { min: 1, max: 10 },
): NetGame<SoloState<S>, SoloView<B>> {
  const show = (board: S): B =>
    rules.view ? rules.view(board) : (board as unknown as B)

  const standings = (state: SoloState<S>, players: number): Standing[] =>
    Array.from({ length: players }, (_, player) => {
      const board =
        state.mode === 'race' ? state.boards[player] : state.boards[0]
      const place = state.winners.indexOf(player)
      return {
        player,
        progress: rules.progress(board),
        result: rules.finished(board),
        place: state.mode === 'race' && place !== -1 ? place + 1 : null,
      }
    })

  const players = (state: SoloState<S>) => state.rngs.length

  return {
    seats,
    options: [MODE_OPTION, ...(rules.options ?? [])],

    init(count, rng, options) {
      const mode: SoloMode = options.mode === 'coop' ? 'coop' : 'race'
      const seed = Math.floor(rng() * 2 ** 32)
      const rngs = Array.from({ length: count }, () => seededRng(seed))
      const boards =
        mode === 'race'
          ? rngs.map((boardRng) => rules.init(boardRng, options))
          : [rules.init(rngs[0], options)]
      return { mode, boards, rngs, winners: [] }
    },

    toAct(state) {
      if (state.mode === 'coop') {
        return rules.finished(state.boards[0])
          ? []
          : Array.from({ length: players(state) }, (_, i) => i)
      }
      return state.boards.flatMap((board, i) =>
        rules.finished(board) ? [] : [i],
      )
    },

    apply(state, player, action) {
      const index = state.mode === 'race' ? player : 0
      const board = state.boards[index]
      if (!board || rules.finished(board)) return null
      // Co-op shares one board, and so one stream; a race gives each player
      // their own, so equal moves meet equal luck.
      const next = rules.apply(board, action, state.rngs[index])
      if (!next) return null
      const boards = state.boards.slice()
      boards[index] = next
      const winners =
        state.mode === 'race' && rules.finished(next) === 'won'
          ? [...state.winners, player]
          : state.winners
      return { ...state, boards, winners }
    },

    view(state, player) {
      const table = standings(state, players(state))
      let index = 0
      if (state.mode === 'race') {
        if (player !== null) index = player
        else {
          // Watchers follow whoever is furthest along.
          const leader = [...table].sort((a, b) => b.progress - a.progress)[0]
          index = leader?.player ?? 0
        }
      }
      return {
        mode: state.mode,
        board: show(state.boards[index]),
        boardOf: state.mode === 'race' ? index : null,
        standings: table,
        over:
          state.mode === 'coop'
            ? rules.finished(state.boards[0]) !== null
            : state.boards.every((board) => rules.finished(board) !== null),
      }
    },
  }
}
