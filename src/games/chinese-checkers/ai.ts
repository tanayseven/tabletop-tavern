import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  applyMove,
  HOLE_COUNT,
  legalMoves,
  movesFor,
  other,
  rowsToGo,
  winnerAfter,
  type Game,
  type Hole,
  type Move,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Like Advanced Tic Tac Toe's, Hard here is strong but beatable: the star has
// far too many positions to search to the end, so the blurb must not promise
// what Tic Tac Toe's does.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Moves completely at random, often the wrong way.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Moves forward when it can, but never looks for long jumps.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Takes its longest jump each turn, and brings up stragglers.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Builds ladders and spoils yours. Strong, but not unbeatable.',
  },
]

/**
 * How many of its most promising moves Hard looks past. Each one costs a full
 * move search for both sides, so this cap is what keeps Hard prompt.
 */
export const HARD_CANDIDATES = 24

/** Rows a move carries its peg towards the mover's target. */
export function gain(move: Move, side: Side): number {
  return rowsToGo(move.from, side) - rowsToGo(move.to, side)
}

function winsFor(pegs: readonly Hole[], move: Move, side: Side): boolean {
  return winnerAfter(applyMove(pegs, move), side) === side
}

/** Very Easy: any legal move at all, sideways and backwards included. */
function randomMove(moves: readonly Move[], rng: Rng): Move {
  return pick(moves, rng)
}

/**
 * Easy: a random forward move; failing that a random sideways one; failing
 * that a random backward one. Any forward move will do -- a single step is as
 * good as a long jump to it, which is what keeps it slow.
 */
function forwardMove(moves: readonly Move[], side: Side, rng: Rng): Move {
  const forward = moves.filter((m) => gain(m, side) > 0)
  if (forward.length > 0) return pick(forward, rng)
  const sideways = moves.filter((m) => gain(m, side) === 0)
  return pick(sideways.length > 0 ? sideways : moves, rng)
}

/**
 * Medium: the move that gains the most rows. Gain always dominates; among
 * equal gains the rearmost peg is preferred, and a little noise keeps games
 * from repeating without ever outweighing a whole row of difference.
 */
function greedyMove(moves: readonly Move[], side: Side, rng: Rng): Move {
  let best = moves[0]
  let bestScore = -Infinity
  for (const move of moves) {
    const score =
      gain(move, side) * 100 + rowsToGo(move.from, side) * 2 + rng() * 3
    if (score > bestScore) {
      bestScore = score
      best = move
    }
  }
  return best
}

/**
 * The most a side could gain with its next move from `pegs`, with a win
 * counted as more than any gain. Used by Hard to value the ladders a move
 * builds for itself and hands to its opponent.
 */
export function bestGain(pegs: readonly Hole[], side: Side): number {
  let best = 0
  for (const move of movesFor(pegs, side)) {
    if (winsFor(pegs, move, side)) return 100
    best = Math.max(best, gain(move, side))
  }
  return best
}

/** How spread out a side's pegs are: rows between its front and back peg. */
function spread(pegs: readonly Hole[], side: Side): number {
  let near = Infinity
  let far = -Infinity
  for (let i = 0; i < HOLE_COUNT; i++) {
    if (pegs[i] !== side) continue
    const rows = rowsToGo(i, side)
    near = Math.min(near, rows)
    far = Math.max(far, rows)
  }
  return far - near
}

/**
 * Hard: shortlists its most promising moves, then weighs each one's own gain
 * against the best move it would leave itself next turn and the best it would
 * hand the opponent, favouring rearmost pegs and a compact group. One ply of
 * look-ahead each way, over at most `HARD_CANDIDATES` moves.
 */
function lookAheadMove(
  pegs: readonly Hole[],
  moves: readonly Move[],
  side: Side,
  rng: Rng,
): Move {
  const shortlist = moves
    .map((move) => ({
      move,
      key: gain(move, side) * 2 + rowsToGo(move.from, side) * 0.2 + rng(),
    }))
    .sort((a, b) => b.key - a.key)
    .slice(0, HARD_CANDIDATES)

  let best = shortlist[0].move
  let bestScore = -Infinity
  for (const { move } of shortlist) {
    const after = applyMove(pegs, move)
    const score =
      gain(move, side) +
      0.8 * bestGain(after, side) -
      0.5 * bestGain(after, other(side)) +
      rowsToGo(move.from, side) * 0.15 -
      spread(after, side) * 0.1 +
      rng() * 0.3
    if (score > bestScore) {
      bestScore = score
      best = move
    }
  }
  return best
}

/**
 * The computer's move for whoever is to move in `game`. Every level but Very
 * Easy takes a winning move whenever one is available. Deterministic for a
 * given `rng`; `() => 0` is what the tests use.
 *
 * Throws if there is no move to make -- the game is over, or the mover has
 * no legal move, which the rules settle as a pass before the computer is
 * ever asked.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Move {
  const moves = legalMoves(game)
  if (moves.length === 0) throw new Error('No legal move to choose from')
  const side = game.turn

  if (difficulty === 'very-easy') return randomMove(moves, rng)

  const win = moves.find((m) => winsFor(game.pegs, m, side))
  if (win) return win

  if (difficulty === 'easy') return forwardMove(moves, side, rng)
  if (difficulty === 'medium') return greedyMove(moves, side, rng)
  return lookAheadMove(game.pegs, moves, side, rng)
}
