import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  centre,
  chainAt,
  count,
  lineFromEdge,
  neighbours,
  other,
  type Placement,
  type Stone,
} from './board'
import { tryPlace, type Game } from './game'
import { encode, estimateDead, isOwnEye, playout } from './playout'

export type { Difficulty, Rng } from '../shared/difficulty'

// Deliberately not Tic Tac Toe's wording. Go cannot be searched to the end,
// so Hard is strong but beatable, and the blurb must not promise otherwise.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Plays anywhere legal, at random.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Captures and escapes atari, but looks no further.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Weighs every point by what it does at once.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Tries its best moves out to the end. Strong, but beatable.',
  },
]

/**
 * Hard's thinking cap: its best few moves by Medium's judgement, each tried
 * out in this many random finishes. Fixed per size, so it always answers
 * promptly whatever the position.
 */
export const HARD_BUDGET: Record<number, { candidates: number; runs: number }> =
  {
    9: { candidates: 8, runs: 20 },
    13: { candidates: 6, runs: 16 },
  }

/** Play-outs behind the "am I ahead?" check after the opponent passes. */
export const AHEAD_RUNS = 24

/** Past this many moves (passes included) the computer always passes. */
export function moveLimit(size: number): number {
  return 3 * size * size
}

export type Choice = number | 'pass'

interface Candidate {
  readonly point: number
  readonly placed: Placement
}

interface Judged extends Candidate {
  readonly score: number
  readonly captured: number
  /** Own stones lifted out of atari by this move. */
  readonly saves: number
  /** Leaves its own chain on one liberty without capturing anything. */
  readonly selfAtari: boolean
}

/** Every legal point except the mover's own eyes, which are never worth filling. */
export function candidates(game: Game): Candidate[] {
  const codes = encode(game.points)
  const colour = game.turn === 'black' ? 1 : 2
  const out: Candidate[] = []
  for (let point = 0; point < game.points.length; point++) {
    if (game.points[point] !== null) continue
    if (isOwnEye(codes, game.size, point, colour)) continue
    const placed = tryPlace(game, point)
    if (typeof placed !== 'string') out.push({ point, placed })
  }
  return out
}

/**
 * Medium's judgement of one move, by what it does at once: stones captured,
 * chains rescued from atari, opposing chains put in atari, liberties gained,
 * and the third and fourth lines over the edge.
 */
function judge(game: Game, { point, placed }: Candidate): Judged {
  const { size, turn } = game
  const near = neighbours(size)[point]
  const captured = placed.captured.length
  let score = captured * 10

  let rescued = 0
  const counted = new Set<number>()
  for (const j of near) {
    if (game.points[j] !== turn || counted.has(j)) continue
    const before = chainAt(game.points, size, j)
    for (const s of before.stones) counted.add(s)
    if (before.liberties.length === 1) rescued += before.stones.length
  }

  const mine = chainAt(placed.points, size, point)
  const liberties = mine.liberties.length
  const saves = liberties >= 2 ? rescued : 0
  const selfAtari = liberties === 1 && captured === 0
  score += saves * 8
  if (selfAtari) score -= 8 * mine.stones.length

  if (liberties >= 2) {
    const ataried = new Set<number>()
    for (const j of near) {
      if (placed.points[j] !== other(turn) || ataried.has(j)) continue
      const theirs = chainAt(placed.points, size, j)
      for (const s of theirs.stones) ataried.add(s)
      if (theirs.liberties.length === 1) score += 3 * theirs.stones.length
    }
  }

  score += Math.min(liberties, 4) * 0.5
  const line = lineFromEdge(size, point)
  if (line === 1) score -= 2
  else if (line === 3 || line === 4) score += 1

  return { point, placed, score, captured, saves, selfAtari }
}

/** Area totals on `points` with no marking, as one side's lead. */
function leadFor(
  stone: Stone,
  points: readonly (Stone | null)[],
  size: number,
  dead?: ReadonlySet<number>,
) {
  const { black, white } = count(points, size, dead)
  return stone === 'black' ? black - white : white - black
}

/** Whether the player to move is ahead on its own estimate of the final count. */
export function isAhead(game: Game, rng: Rng, runs = AHEAD_RUNS): boolean {
  const dead = estimateDead(game.points, game.size, game.turn, rng, runs)
  return leadFor(game.turn, game.points, game.size, dead) > 0
}

/**
 * The computer's move for whoever is to play: a point, or a pass.
 *
 * Every level passes past the move limit, when nothing but its own eyes is
 * left, or straight after the opponent's pass if it is ahead. It never
 * resigns.
 */
export function chooseMove(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Choice {
  if (game.phase !== 'play') return 'pass'
  if (game.moves >= moveLimit(game.size)) return 'pass'
  if (game.passes === 1 && isAhead(game, rng)) return 'pass'

  const list = candidates(game)
  if (list.length === 0) return 'pass'
  if (difficulty === 'very-easy') return pick(list, rng).point

  const empty = game.points.every((p) => p === null)
  if (empty && difficulty !== 'easy') return centre(game.size)

  const judged = list.map((c) => judge(game, c))

  if (difficulty === 'easy') {
    const takes = judged.filter((m) => m.captured > 0)
    if (takes.length > 0) return pick(takes, rng).point
    const rescues = judged.filter((m) => m.saves > 0)
    if (rescues.length > 0) return pick(rescues, rng).point
    const safe = judged.filter((m) => !m.selfAtari)
    return pick(safe.length > 0 ? safe : judged, rng).point
  }

  // Stable, so equal scores keep board order and a given Rng replays exactly.
  judged.sort((a, b) => b.score - a.score)

  if (difficulty === 'medium') {
    const best = judged[0].score
    return pick(
      judged.filter((m) => m.score >= best - 0.5),
      rng,
    ).point
  }

  return hardChoice(game, judged, rng)
}

/**
 * How much one point of Medium's score is worth against Hard's win rate: a
 * captured stone (10 points) counts for 15% of the play-outs. Random finishes
 * saturate once a side is comfortably ahead -- it wins nearly all of them
 * whichever capture it takes -- so without this Hard would pick between a
 * one-stone and a three-stone capture by noise. Tuned in self-play: higher and
 * Hard drifts back towards Medium on 13x13; lower and it misses captures.
 */
export const HARD_SCORE_WEIGHT = 0.015

/**
 * Hard: finishes the game at random many times after each of Medium's best
 * few moves and plays the one that wins most often, with a small share of
 * Medium's score to settle close calls and ties. Bounded by a fixed number of play-outs, never by the position.
 */
function hardChoice(game: Game, judged: readonly Judged[], rng: Rng): number {
  const budget = HARD_BUDGET[game.size]
  let best = judged[0]
  let bestValue = -Infinity
  for (const move of judged.slice(0, budget.candidates)) {
    let wins = 0
    for (let k = 0; k < budget.runs; k++) {
      const final = playout(
        move.placed.points,
        game.size,
        other(game.turn),
        rng,
      )
      if (leadFor(game.turn, final, game.size) > 0) wins++
    }
    const value = wins / budget.runs + move.score * HARD_SCORE_WEIGHT
    if (value > bestValue) {
      best = move
      bestValue = value
    }
  }
  return best.point
}

/**
 * Whether the computer, playing `computer`, accepts the current marking: no
 * stone of its own it thinks alive is marked dead, and no opposing stone it
 * thinks dead is marked alive. The player may always concede more.
 */
export function acceptsMarking(game: Game, computer: Stone): boolean {
  for (let i = 0; i < game.points.length; i++) {
    const stone = game.points[i]
    if (stone === null) continue
    const markedDead = game.dead.has(i)
    const thinksDead = game.suggested.has(i)
    if (stone === computer && markedDead && !thinksDead) return false
    if (stone !== computer && !markedDead && thinksDead) return false
  }
  return true
}
