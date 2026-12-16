import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  allScoring,
  bank,
  choose,
  DICE,
  hasScore,
  isSixDiceCombination,
  other,
  roll,
  rollIndices,
  scoreSet,
  scoringSubsets,
  TARGET,
  type Face,
  type Game,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// The dice decide a great deal, so no blurb promises a win -- not even Hard's,
// which looks one roll ahead rather than following a worked-out best strategy.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Keeps any scoring dice and banks on a coin flip.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Keeps every scoring die and banks as soon as it has 300.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Leaves lone 5s to roll more dice, and banks by how many are left.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Weighs every choice against the odds. Strong, but beatable.',
  },
]

/** A computer turn's decision after a scoring roll: what to keep, then what. */
export interface Decision {
  /** Tray indices of the dice to set aside. */
  keep: number[]
  action: 'roll' | 'bank'
}

/** Easy banks at this turn total. */
export const EASY_BANK_AT = 300

/**
 * Medium's bank thresholds, by how many dice it would roll next. It never
 * banks with six to roll (index 6), since a six-dice roll almost never farkles.
 */
export const MEDIUM_BANK_AT: readonly number[] = [
  Infinity,
  300,
  300,
  400,
  1000,
  2000,
  Infinity,
]

export interface Option {
  keep: number[]
  /** Turn total if this set is kept. */
  total: number
  /** Dice the next roll would use. */
  left: number
}

function optionFor(game: Game, keep: number[]): Option {
  const faces = keep.map((i) => game.dice[i].face as Face)
  const free = rollIndices(game).length
  const left = free - keep.length
  return {
    keep,
    total: game.turnTotal + scoreSet(faces)!,
    left: left === 0 ? DICE : left,
  }
}

/** Every distinct scoring set in the latest roll, as tray indices. */
function options(game: Game): Option[] {
  const indices = rollIndices(game)
  const faces = indices.map((i) => game.dice[i].face as Face)
  const seen = new Set<string>()
  const result: Option[] = []
  for (const set of scoringSubsets(faces)) {
    // Two 1s at different places in the tray are the same choice.
    const key = set
      .map((i) => faces[i])
      .sort()
      .join('')
    if (seen.has(key)) continue
    seen.add(key)
    result.push(
      optionFor(
        game,
        set.map((i) => indices[i]),
      ),
    )
  }
  return result
}

/** Every scoring die in the latest roll, as tray indices. */
function keepAll(game: Game): number[] {
  const indices = rollIndices(game)
  const faces = indices.map((i) => game.dice[i].face as Face)
  return allScoring(faces)!.map((i) => indices[i])
}

/** Banking now would take the computer to the target or past it. */
function reachesTarget(game: Game, option: Option): boolean {
  return game.scores[game.turn] + option.total >= TARGET
}

/** On the final turn: banking now would put it ahead of the leader. */
function passesLeader(game: Game, option: Option): boolean {
  const leader = game.leader ?? other(game.turn)
  return game.scores[game.turn] + option.total > game.scores[leader]
}

function veryEasy(game: Game, rng: Rng): Decision {
  const option = pick(options(game), rng)
  return { keep: option.keep, action: rng() < 0.5 ? 'bank' : 'roll' }
}

function easy(game: Game): Decision {
  const option = optionFor(game, keepAll(game))
  // It plays its final turn the same way, and may bank itself into a loss.
  const action =
    option.total >= EASY_BANK_AT ||
    option.left < 3 ||
    reachesTarget(game, option)
      ? 'bank'
      : 'roll'
  return { keep: option.keep, action }
}

/**
 * Every scoring die except single 5s -- any 5 not part of three or more 5s or
 * of a six-dice combination -- which go back to be rolled again, as long as
 * something else is being kept.
 */
export function mediumKeep(game: Game): number[] {
  const all = keepAll(game)
  const faces = all.map((i) => game.dice[i].face as Face)
  if (isSixDiceCombination(faces)) return all
  const fives = faces.filter((f) => f === 5).length
  if (fives >= 3) return all
  const rest = all.filter((i) => game.dice[i].face !== 5)
  return rest.length > 0 ? rest : all
}

function medium(game: Game): Decision {
  // Leaving a lone 5 behind is for building a turn, not for finishing one:
  // when keeping every scoring die would reach the target (or pass the leader
  // on the final turn), it keeps them all and banks.
  const whole = optionFor(game, keepAll(game))
  const finishes =
    game.leader !== null
      ? passesLeader(game, whole)
      : reachesTarget(game, whole)
  if (finishes) return { keep: whole.keep, action: 'bank' }

  const option = optionFor(game, mediumKeep(game))
  if (game.leader !== null) {
    return {
      keep: option.keep,
      action: passesLeader(game, option) ? 'bank' : 'roll',
    }
  }
  const action =
    reachesTarget(game, option) || option.total >= MEDIUM_BANK_AT[option.left]
      ? 'bank'
      : 'roll'
  return { keep: option.keep, action }
}

// ---------------------------------------------------------------------------
// Hard's odds
// ---------------------------------------------------------------------------

export interface RollOdds {
  /** Chance a roll of this many dice scores nothing. */
  farkle: number
  /** The most a roll can be scored for, averaged over rolls that score. */
  gain: number
}

/**
 * The odds for rolling n dice, n = 1..6, worked out exactly by walking every
 * distinct multiset of faces (462 of them for six dice) weighted by how many
 * orderings produce it. Done once, on first use, in well under a millisecond
 * of work per multiset -- so a Hard decision is a table lookup per option.
 */
let oddsTable: RollOdds[] | null = null

function factorial(n: number): number {
  return n <= 1 ? 1 : n * factorial(n - 1)
}

function bestScore(faces: readonly Face[]): number {
  let best = 0
  for (const set of scoringSubsets(faces)) {
    best = Math.max(best, scoreSet(set.map((i) => faces[i]))!)
  }
  return best
}

function oddsFor(n: number): RollOdds {
  let farkle = 0
  let gain = 0
  const faces: Face[] = []
  const walk = (from: Face) => {
    if (faces.length === n) {
      const counts = [0, 0, 0, 0, 0, 0, 0]
      for (const f of faces) counts[f] += 1
      const orderings =
        factorial(n) / counts.reduce((acc, c) => acc * factorial(c), 1)
      const p = orderings / 6 ** n
      if (hasScore(faces)) gain += p * bestScore(faces)
      else farkle += p
      return
    }
    for (let f = from; f <= 6; f++) {
      faces.push(f as Face)
      walk(f as Face)
      faces.pop()
    }
  }
  walk(1)
  return { farkle, gain: gain / (1 - farkle) }
}

/** Indexed by dice count; index 0 is unused. */
export function rollOdds(): readonly RollOdds[] {
  if (oddsTable === null) {
    oddsTable = [{ farkle: 1, gain: 0 }]
    for (let n = 1; n <= DICE; n++) oddsTable.push(oddsFor(n))
  }
  return oddsTable
}

/** Expected turn total after rolling on from `option`: a farkle is worth 0. */
export function rollOnValue(option: Option): number {
  const odds = rollOdds()[option.left]
  return (1 - odds.farkle) * (option.total + odds.gain)
}

function best<T>(items: readonly T[], value: (item: T) => number): T {
  let top = items[0]
  let topValue = value(top)
  for (const item of items.slice(1)) {
    const v = value(item)
    if (v > topValue) {
      top = item
      topValue = v
    }
  }
  return top
}

function hard(game: Game): Decision {
  const all = options(game)

  // Banking to the target, or past the leader on the final turn, settles it:
  // take the biggest such bank rather than gamble on more.
  const finishing = all.filter((o) =>
    game.leader !== null ? passesLeader(game, o) : reachesTarget(game, o),
  )
  if (finishing.length > 0) {
    return { keep: best(finishing, (o) => o.total).keep, action: 'bank' }
  }

  if (game.leader !== null) {
    // Behind on the final turn, banking is a certain loss.
    return { keep: best(all, rollOnValue).keep, action: 'roll' }
  }

  // One roll ahead: for each set, the better of banking it and rolling on.
  const choice = best(all, (o) => Math.max(o.total, rollOnValue(o)))
  return {
    keep: choice.keep,
    action: rollOnValue(choice) > choice.total ? 'roll' : 'bank',
  }
}

/**
 * What the computer does with a scoring roll in front of it. Only meaningful
 * in the `choose` phase; the start of a turn is always just a roll.
 */
export function decide(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Decision {
  switch (difficulty) {
    case 'very-easy':
      return veryEasy(game, rng)
    case 'easy':
      return easy(game)
    case 'medium':
      return medium(game)
    case 'hard':
      return hard(game)
  }
}

/**
 * One whole computer action: roll at the start of a turn, otherwise choose
 * and then roll on or bank. The component splits this in two so the chosen
 * dice are visible for a moment; the tests and play-outs use it whole.
 */
export function playStep(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Game {
  if (game.phase === 'roll') return roll(game, rng)
  if (game.phase !== 'choose') return game
  const decision = decide(game, difficulty, rng)
  const chosen = choose(game, decision.keep)
  return decision.action === 'bank' ? bank(chosen) : roll(chosen, rng)
}
