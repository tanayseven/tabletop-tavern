import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  CENTRE,
  columnOf,
  DIRECTIONS,
  inside,
  other,
  POINT_COUNT,
  rowOf,
  SIZE,
  WIN_LENGTH,
  wouldWin,
  type Cell,
  type Game,
  type Stone,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Hard's blurb is deliberately modest. Tic Tac Toe's Hard plays perfectly
// because that game can be searched to the end; this one looks two moves deep
// and a player who builds two threats at once beats it.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Places stones at random next to the others.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Takes a five and blocks yours, otherwise plays at random.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Builds its own lines and blocks yours, one move at a time.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks at your best reply. Strong, but two threats at once beat it.',
  },
]

/**
 * Empty points within `reach` squares (in any direction) of any stone. On an
 * empty board that is just the centre, which is how every level opens there
 * when it plays Black.
 */
export function candidates(cells: readonly Cell[], reach: number): number[] {
  const out: number[] = []
  let anyStone = false
  for (let i = 0; i < POINT_COUNT; i++) {
    if (cells[i] !== null) {
      anyStone = true
      continue
    }
    const row = rowOf(i)
    const column = columnOf(i)
    let near = false
    for (let dr = -reach; dr <= reach && !near; dr++) {
      for (let dc = -reach; dc <= reach && !near; dc++) {
        const r = row + dr
        const c = column + dc
        if (inside(r, c) && cells[r * SIZE + c] !== null) near = true
      }
    }
    if (near) out.push(i)
  }
  if (!anyStone) return [CENTRE]
  return out
}

/**
 * Indexed by how many of a side's stones a five-point window would hold *after*
 * the move (ATTACK) or already holds (DEFEND). A window the other side has
 * touched can never become a five, so it is worth nothing to either.
 */
const ATTACK = [0, 1, 8, 60, 1000, 100000]
const DEFEND = [0, 1, 6, 50, 5000, 0]

export interface PointScore {
  /** How much a stone here builds `stone`'s own lines. */
  attack: number
  /** How much a stone here spoils the opponent's. */
  defend: number
  total: number
}

/**
 * Medium's judgement of one empty point: the sum over every five-point window
 * through it, in all four directions, that is still open to one side. Pure
 * counting -- no lookahead -- so it costs a fixed hundred cell reads.
 */
export function scorePoint(
  cells: readonly Cell[],
  index: number,
  stone: Stone,
): PointScore {
  const them = other(stone)
  const row = rowOf(index)
  const column = columnOf(index)
  let attack = 0
  let defend = 0
  for (const [dr, dc] of DIRECTIONS) {
    for (let k = 1 - WIN_LENGTH; k <= 0; k++) {
      const r0 = row + dr * k
      const c0 = column + dc * k
      const r4 = r0 + dr * (WIN_LENGTH - 1)
      const c4 = c0 + dc * (WIN_LENGTH - 1)
      if (!inside(r0, c0) || !inside(r4, c4)) continue
      let mine = 0
      let theirs = 0
      for (let s = 0; s < WIN_LENGTH; s++) {
        const cell = cells[(r0 + dr * s) * SIZE + c0 + dc * s]
        if (cell === stone) mine++
        else if (cell === them) theirs++
      }
      if (theirs === 0) attack += ATTACK[mine + 1]
      if (mine === 0) defend += DEFEND[theirs]
    }
  }
  return { attack, defend, total: attack + 0.9 * defend }
}

/** The first point among `points` where `stone` would make five, if any. */
function winningPoint(
  cells: readonly Cell[],
  points: readonly number[],
  stone: Stone,
): number | null {
  return points.find((i) => wouldWin(cells, i, stone)) ?? null
}

interface Ranked {
  index: number
  score: number
}

function ranked(
  cells: readonly Cell[],
  points: readonly number[],
  stone: Stone,
): Ranked[] {
  return points
    .map((index) => ({ index, score: scorePoint(cells, index, stone).total }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
}

/** How many of its best-scoring moves Hard looks past, per turn. */
export const HARD_BREADTH = 8

/**
 * Hard: for its few most promising moves, find the opponent's strongest reply
 * and prefer the move that leaves the weakest one. Work is capped at
 * `HARD_BREADTH` moves times every reply, so a turn is a few hundred thousand
 * cell reads however crowded the board is.
 */
function hardMove(
  cells: readonly Cell[],
  options: readonly Ranked[],
  stone: Stone,
  rng: Rng,
): number {
  const them = other(stone)
  const trial = [...cells]
  let bestMove = options[0].index
  let bestValue = -Infinity
  for (const { index, score } of options.slice(0, HARD_BREADTH)) {
    trial[index] = stone
    let reply = 0
    for (const answer of candidates(trial, 2)) {
      const threat = scorePoint(trial, answer, them)
      reply = Math.max(reply, threat.attack + 0.5 * threat.defend)
    }
    trial[index] = null
    // The rng term only breaks near-ties, so games differ without Hard ever
    // preferring a clearly worse move.
    const value = score - 0.7 * reply + rng() * 0.01
    if (value > bestValue) {
      bestValue = value
      bestMove = index
    }
  }
  return bestMove
}

/**
 * Picks `stone`'s next point at the given difficulty. Callers must check the
 * game is still in progress first -- a finished or full board has no move.
 */
export function chooseMove(
  game: Game,
  stone: Stone,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): number {
  const { cells } = game
  const near = candidates(cells, 1)
  if (difficulty === 'very-easy') return pick(near, rng)

  // Reach 2 for everything that looks for lines: a point that completes or
  // blocks a five always touches a stone, but one that builds an open three
  // can sit a square away from the nearest.
  const wide = candidates(cells, 2)
  const win = winningPoint(cells, wide, stone)
  if (win !== null) return win
  const block = winningPoint(cells, wide, other(stone))
  if (block !== null) return block
  if (difficulty === 'easy') return pick(near, rng)

  const options = ranked(cells, wide, stone)
  if (difficulty === 'medium') {
    // "One of the best": anything within a tenth of the top score, so games
    // differ without Medium ever stepping away from an obvious block.
    const best = options[0].score
    return pick(
      options.filter((o) => o.score >= best * 0.9),
      rng,
    ).index
  }
  return hardMove(cells, options, stone, rng)
}
