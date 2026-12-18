import type { GameOption, NetGame } from '../../lib/net/protocol'
import type { Rng } from '../shared/difficulty'
import { chooseAction, DIFFICULTIES } from './ai'
import {
  canDraw,
  canPass,
  deal,
  HIGHEST,
  legalPlays,
  newMatch,
  nextRound,
  play,
  tileOf,
  type Action as RoundAction,
  type Done,
  type Laid,
  type Match,
  type Play,
  type RoundResult,
  type Seat,
  type Tile,
  type Variant,
} from './game'

/**
 * Dominoes as the host runs it online: the same two-player Block and Draw
 * games as at one device. Players 0 and 1 are the two seats.
 *
 * Each player's tiles are theirs alone and the boneyard is nobody's: a view
 * carries the viewer's own tiles and only counts of the rest, until a hand
 * ends and both hands are turned face up, as they are at one device.
 *
 * The host's device flips the coin for who leads the first hand; after that
 * the rules decide, as at one device. Play Again starts a fresh match with a
 * fresh toss.
 */

export interface OnlineState {
  match: Match
}

export type Action =
  | { type: 'play'; tile: Tile; end: 'left' | 'right' }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'next' }
  | { type: 'again' }

/** What one player (or a watcher) may see. */
export interface DominoesView {
  variant: Variant
  target: number
  scores: readonly [number, number]
  roundNumber: number
  /** Set once a score reaches the target. */
  winner: Seat | null
  line: readonly Laid[]
  laidLeft: number
  turn: Seat
  /** Tiles in each hand. */
  counts: readonly [number, number]
  boneyard: number
  /** Your own tiles; `null` for a watcher. */
  hand: readonly Tile[] | null
  /** Both hands face up, once the hand has ended; otherwise `null`. */
  shown: readonly [readonly Tile[], readonly Tile[]] | null
  /** The last action. A drawn tile is named only to the player who drew it. */
  last: Done | { seat: Seat; kind: 'draw'; tile: null } | null
  result: RoundResult | null
  /** What you may do now, when it's your turn; `null` otherwise. */
  moves: { plays: Play[]; draw: boolean; pass: boolean } | null
}

export const VARIANT_OPTION: GameOption = {
  id: 'variant',
  label: 'Game',
  choices: [
    { id: 'block', label: "Block: a player who can't play passes" },
    { id: 'draw', label: "Draw: a player who can't play draws" },
  ],
}

function pip(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= HIGHEST
  )
}

function parse(action: unknown): Action | null {
  if (!action || typeof action !== 'object') return null
  const a = action as Record<string, unknown>
  switch (a.type) {
    case 'play': {
      const tile = a.tile
      if (
        !Array.isArray(tile) ||
        tile.length !== 2 ||
        !pip(tile[0]) ||
        !pip(tile[1]) ||
        (a.end !== 'left' && a.end !== 'right')
      ) {
        return null
      }
      return { type: 'play', tile: tileOf(tile[0], tile[1]), end: a.end }
    }
    case 'draw':
    case 'pass':
    case 'next':
    case 'again':
      return { type: a.type }
    default:
      return null
  }
}

function freshMatch(variant: Variant, rng: Rng): Match {
  const leader: Seat = rng() < 0.5 ? 0 : 1
  return newMatch(variant, leader, deal(rng))
}

export function isOver(state: OnlineState): boolean {
  return state.match.winner !== null
}

export const dominoes: NetGame<OnlineState, DominoesView> = {
  seats: { min: 2, max: 2 },
  options: [VARIANT_OPTION],

  init(_players, rng, options) {
    const variant: Variant = options.variant === 'draw' ? 'draw' : 'block'
    return { match: freshMatch(variant, rng) }
  },

  toAct(state) {
    // Between hands and after the match, either player may carry on.
    if (state.match.round.result) return [0, 1]
    return [state.match.round.turn]
  },

  apply(state, player, raw, rng) {
    const action = parse(raw)
    if (!action) return null
    const { match } = state
    const round = match.round

    if (action.type === 'again') {
      if (match.winner === null) return null
      return { match: freshMatch(match.variant, rng) }
    }
    if (action.type === 'next') {
      if (!round.result || match.winner !== null) return null
      return { match: nextRound(match, deal(rng)) }
    }

    if (round.result || round.turn !== player) return null
    const move: RoundAction =
      action.type === 'play'
        ? { kind: 'play', tile: action.tile, end: action.end }
        : { kind: action.type }
    const next = play(match, move)
    return next === match ? null : { match: next }
  },

  view(state, player) {
    const { match } = state
    const round = match.round
    const yours = player === 0 || player === 1 ? (player as Seat) : null
    const last = round.last
    const myTurn = yours !== null && !round.result && round.turn === yours
    return {
      variant: match.variant,
      target: match.target,
      scores: match.scores,
      roundNumber: match.roundNumber,
      winner: match.winner,
      line: round.line,
      laidLeft: round.laidLeft,
      turn: round.turn,
      counts: [round.hands[0].length, round.hands[1].length],
      boneyard: round.boneyard.length,
      hand: yours === null ? null : round.hands[yours],
      shown: round.result ? round.hands : null,
      last:
        last?.kind === 'draw' && last.seat !== yours
          ? { seat: last.seat, kind: 'draw', tile: null }
          : last,
      result: round.result,
      moves: myTurn
        ? {
            plays: legalPlays(round),
            draw: canDraw(round),
            pass: canPass(round),
          }
        : null,
    }
  },

  computer: {
    difficulties: DIFFICULTIES,
    choose(state, _player, difficulty, rng) {
      const round = state.match.round
      // Dealing the next hand, or a new match, is the people's call.
      if (round.result) return null
      const action = chooseAction(round, difficulty, rng)
      return action.kind === 'play'
        ? { type: 'play', tile: action.tile, end: action.end }
        : { type: action.kind }
    },
  },
}
