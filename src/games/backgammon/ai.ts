import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  allPlays,
  BAR,
  CHECKERS,
  diceFor,
  highestPoint,
  OFF,
  other,
  pips,
  resultOf,
  type Budget,
  type Play,
  type Position,
  type Side,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Honest wording, per the doc: with dice in play no level is unbeatable, and
// the blurbs must not suggest otherwise.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  { id: 'very-easy', label: 'Very Easy', blurb: 'Moves completely at random.' },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Hits whenever it can, and never notices the danger.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Judges the position each move leaves behind.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Looks one roll ahead. Strong, but the dice can beat anyone.',
  },
]

/** How many of Medium's best plays Hard looks a roll beyond. */
export const HARD_CANDIDATES = 6

/**
 * A cap on the positions Hard's look-ahead may visit, counted rather than
 * timed so the choice stays deterministic. Past it, Hard settles for the best
 * candidate examined so far -- at worst Medium's choice.
 */
export const HARD_NODE_BUDGET = 400_000

/** Rolls (out of 36) that hit a checker n pips away, ignoring blocks. */
const SHOTS = [
  0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0,
  1,
]

/** The 21 different rolls, each with how many of the 36 throws give it. */
export const ROLLS: readonly (readonly [number, number, number])[] = (() => {
  const rolls: [number, number, number][] = []
  for (let a = 1; a <= 6; a++) {
    for (let b = a; b <= 6; b++) rolls.push([a, b, a === b ? 1 : 2])
  }
  return rolls
})()

/** Have the two armies still to pass each other? */
function contact(position: Position): boolean {
  return highestPoint(position.light) + highestPoint(position.dark) > 25
}

/** How much `side` stands to lose to its opponent's next roll. */
function risk(position: Position, side: Side): number {
  const own = position[side]
  const opp = position[other(side)]
  // Where the opposing checkers stand, in our numbering.
  const hitters: number[] = []
  for (let j = 1; j <= BAR; j++) if (opp[j]) hitters.push(25 - j)

  let total = 0
  for (let i = 1; i <= 24; i++) {
    if (own[i] !== 1) continue
    let shots = 0
    for (const from of hitters) {
      const distance = i - from
      if (distance >= 1 && distance <= 24) shots += SHOTS[distance]
    }
    // Weighted by how much ground the blot would lose if hit.
    total += (Math.min(36, shots) / 36) * (25 - i + 2)
  }
  return total
}

/** Points held, weighted towards home and long walls. */
function structure(position: Position, side: Side): number {
  const own = position[side]
  let value = 0
  let run = 0
  let bestRun = 0
  for (let i = 1; i <= 24; i++) {
    if (own[i] >= 2) {
      run += 1
      bestRun = Math.max(bestRun, run)
      value += i <= 6 ? 4 : i <= 9 ? 2.5 : i >= 19 ? 1.5 : 1
    } else {
      run = 0
    }
    if (own[i] > 3) value -= 0.4 * (own[i] - 3)
  }
  if (bestRun >= 3) value += (bestRun - 2) * 3

  // A closed-ish board is worth more with an opponent on the bar.
  const waiting = position[other(side)][BAR]
  if (waiting) {
    let made = 0
    for (let i = 1; i <= 6; i++) if (own[i] >= 2) made += 1
    value += waiting * made * 1.2
  }
  return value
}

/** How good `position` is for `side`, which has just moved. */
export function evaluate(position: Position, side: Side): number {
  const opp = other(side)
  if (position[side][OFF] === CHECKERS) {
    return 10_000 * resultOf(position, side)
  }
  if (position[opp][OFF] === CHECKERS) {
    return -10_000 * resultOf(position, opp)
  }
  const race = pips(position, opp) - pips(position, side)
  if (!contact(position)) {
    return race + 2 * (position[side][OFF] - position[opp][OFF])
  }
  return (
    race +
    structure(position, side) -
    structure(position, opp) -
    risk(position, side)
  )
}

/**
 * `side`'s expected score once its opponent has thrown each of the 21 rolls
 * and answered with its own best-looking play.
 */
function lookahead(position: Position, side: Side, budget: Budget): number {
  if (position[side][OFF] === CHECKERS) return evaluate(position, side)
  const opp = other(side)
  let total = 0
  for (const [a, b, weight] of ROLLS) {
    const replies = allPlays(position, opp, diceFor([a, b]), budget)
    if (replies.length === 0) {
      total += weight * evaluate(position, side)
      continue
    }
    let best = -Infinity
    for (const reply of replies) {
      best = Math.max(best, evaluate(reply.position, opp))
    }
    total += weight * -best
  }
  return total / 36
}

/** Hits first, then checkers borne off. */
function greedyScore(play: Play, side: Side): number {
  return play.hits * 100 + play.position[side][OFF]
}

/**
 * The play the computer makes with `dice`, or `null` when it has none. Every
 * level picks from the same legal plays, so every level uses the dice in full.
 */
export function choosePlay(
  position: Position,
  side: Side,
  dice: readonly number[],
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Play | null {
  const budget: Budget = { nodes: 0 }
  const plays = allPlays(position, side, dice, budget)
  if (plays.length === 0) return null

  if (difficulty === 'very-easy') return pick(plays, rng)

  if (difficulty === 'easy') {
    const top = Math.max(...plays.map((p) => greedyScore(p, side)))
    return pick(
      plays.filter((p) => greedyScore(p, side) === top),
      rng,
    )
  }

  const scored = plays
    .map((play) => ({ play, value: evaluate(play.position, side) }))
    .sort((a, b) => b.value - a.value)

  if (difficulty === 'medium') {
    const best = scored.filter((s) => s.value === scored[0].value)
    return pick(best, rng).play
  }

  let best = scored[0]
  let bestValue = -Infinity
  for (const candidate of scored.slice(0, HARD_CANDIDATES)) {
    if (budget.nodes > HARD_NODE_BUDGET) break
    const value = lookahead(candidate.play.position, side, budget)
    if (value > bestValue) {
      bestValue = value
      best = candidate
    }
  }
  return best.play
}
