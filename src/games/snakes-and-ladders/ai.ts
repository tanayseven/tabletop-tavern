import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import { outcome, type Overshoot, type Rules } from './game'
import { FINISH, type Layout } from './layouts'

export type { Rng } from '../shared/difficulty'

/**
 * The computer only ever has a decision under "choose your die": which of the
 * two dice to move by. Everywhere else it just rolls, so these three levels
 * are all this game offers -- there is no Very Easy, because there is nothing
 * easier than picking at random.
 */
export type Level = Exclude<Difficulty, 'very-easy'>

export const LEVELS: readonly (DifficultyOption & { id: Level })[] = [
  { id: 'easy', label: 'Easy', blurb: 'Picks one of the two dice at random.' },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Takes a ladder, dodges a snake, otherwise goes further.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Plans a turn ahead -- but the dice still decide most games.',
  },
]

export const DEFAULT_LEVEL: Level = 'medium'

type Pair = readonly [number, number]

/** Which die finishes the game this turn, if either does. */
function finishingDie(
  layout: Layout,
  overshoot: Overshoot,
  from: number,
  dice: Pair,
): 0 | 1 | null {
  if (outcome(layout, overshoot, from, dice[0]).final === FINISH) return 0
  if (outcome(layout, overshoot, from, dice[1]).final === FINISH) return 1
  return null
}

/** The die whose move ends further on, the first one on a tie. */
function furtherDie(finals: Pair): 0 | 1 {
  return finals[1] > finals[0] ? 1 : 0
}

function mediumChoice(rules: Rules, from: number, dice: Pair): 0 | 1 {
  const [a, b] = dice.map((d) =>
    outcome(rules.layout, rules.overshoot, from, d),
  )
  const finals: Pair = [a.final, b.final]

  const ladders = [a.jump === 'ladder', b.jump === 'ladder']
  if (ladders[0] && ladders[1]) return furtherDie(finals)
  if (ladders[0]) return 0
  if (ladders[1]) return 1

  const snakes = [a.jump === 'snake', b.jump === 'snake']
  if (snakes[0] !== snakes[1]) return snakes[0] ? 1 : 0

  return furtherDie(finals)
}

/**
 * How far, on average, a token on `square` gets on its next turn if it then
 * chooses its die as well as possible. Thirty-six rolls, two outcomes each:
 * bounded, and cheap enough to run on every move.
 */
export function expectedNext(
  layout: Layout,
  overshoot: Overshoot,
  square: number,
): number {
  let total = 0
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      total += Math.max(
        outcome(layout, overshoot, square, d1).final,
        outcome(layout, overshoot, square, d2).final,
      )
    }
  }
  return total / 36
}

function hardChoice(rules: Rules, from: number, dice: Pair): 0 | 1 {
  // Plans its own token only, and ignores the six and send-back rules.
  const finals: Pair = [
    outcome(rules.layout, rules.overshoot, from, dice[0]).final,
    outcome(rules.layout, rules.overshoot, from, dice[1]).final,
  ]
  const values = finals.map((square) =>
    expectedNext(rules.layout, rules.overshoot, square),
  )
  if (values[0] !== values[1]) return values[1] > values[0] ? 1 : 0
  return furtherDie(finals)
}

/**
 * Which of two dice a computer seat moves by, as an index into `dice`. Every
 * level takes a die that finishes the game when there is one -- except Easy,
 * which knows nothing at all.
 */
export function chooseDie(
  rules: Rules,
  from: number,
  dice: Pair,
  level: Level,
  rng: Rng = Math.random,
): 0 | 1 {
  if (dice[0] === dice[1]) return 0
  if (level === 'easy') return rng() < 0.5 ? 0 : 1

  const finish = finishingDie(rules.layout, rules.overshoot, from, dice)
  if (finish !== null) return finish

  return level === 'medium'
    ? mediumChoice(rules, from, dice)
    : hardChoice(rules, from, dice)
}
