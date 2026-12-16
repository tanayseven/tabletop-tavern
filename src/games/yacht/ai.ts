import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  DICE,
  FACES,
  MAX_ROLLS,
  choose,
  faceCounts,
  openBoxes,
  roll,
  rollFaces,
  score,
  setHolds,
  type Box,
  type Game,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

// Nobody chooses their dice and Hard plans one turn at a time, so no level
// promises to win: Hard's blurb says "strong" and owns up to being beatable.
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Rolls once, then scores in any open box at random.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Keeps its most common face and takes the most points on offer.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Chases straights and knows which boxes are worth saving.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Weighs every way the dice could fall. Strong, but beatable.',
  },
]

/**
 * What a box is roughly worth when left open. Medium and Hard score each box
 * against this rather than by its raw points, so they will not spend Choice on
 * a poor roll, and will dump a zero on Ones rather than on a straight.
 */
export const PAR: Readonly<Record<Box, number>> = {
  ones: 2,
  twos: 5,
  threes: 8,
  fours: 11,
  fives: 14,
  sixes: 17,
  'full-house': 9,
  'four-of-a-kind': 8,
  'little-straight': 12,
  'big-straight': 12,
  choice: 22,
  yacht: 10,
}

/** One decision for a computer seat once the dice are showing. */
export type Decision =
  | { readonly kind: 'score'; readonly box: Box }
  | { readonly kind: 'roll'; readonly hold: readonly boolean[] }

/**
 * The open box worth most for these dice: by raw points, or against par.
 * Ties go to the box earlier on the sheet.
 */
export function bestBox(
  dice: readonly number[],
  open: readonly Box[],
  usePar: boolean,
): Box {
  let best = open[0]
  let bestValue = -Infinity
  for (const box of open) {
    const value = score(box, dice) - (usePar ? PAR[box] : 0)
    if (value > bestValue) {
      bestValue = value
      best = box
    }
  }
  return best
}

/** The face most dice show; the higher face when two are equally common. */
export function commonFace(dice: readonly number[]): number {
  const counts = faceCounts(dice)
  let face = FACES
  for (let f = FACES; f >= 1; f--) if (counts[f] > counts[face]) face = f
  return face
}

const RUNS = [
  [3, 4, 5, 6],
  [2, 3, 4, 5],
  [1, 2, 3, 4],
]

/** Holds one die of each face in `faces`, and releases the rest. */
function holdOneOf(dice: readonly number[], faces: readonly number[]) {
  const wanted = new Set(faces)
  return dice.map((face) => wanted.delete(face))
}

function mediumHold(dice: readonly number[], open: readonly Box[]) {
  if (open.includes('little-straight') || open.includes('big-straight')) {
    const counts = faceCounts(dice)
    const run = RUNS.find((r) => r.every((f) => counts[f] >= 1))
    if (run) return holdOneOf(dice, run)
  }
  const face = commonFace(dice)
  return dice.map((d) => d === face)
}

/** True when the dice already make an open Yacht, straight or Full House. */
function madeHand(dice: readonly number[], open: readonly Box[]): boolean {
  const made: Box[] = ['yacht', 'little-straight', 'big-straight', 'full-house']
  return made.some((box) => open.includes(box) && score(box, dice) > 0)
}

// --- Hard: expectation over every way the remaining dice can fall ---

/**
 * A multiset of faces as a number: how many dice show face f, in base-6 digit
 * f - 1. A die count never exceeds five, so digits never carry, and adding
 * two keys gives the key of the two multisets together.
 */
type Key = number

const DIGIT = [0, 1, 6, 36, 216, 1296, 7776]

function facesOf(key: Key): number[] {
  const faces: number[] = []
  for (let face = 1; face <= FACES; face++) {
    for (let n = Math.floor(key / DIGIT[face]) % 6; n > 0; n--) faces.push(face)
  }
  return faces
}

/**
 * For m dice, every distinct way they can land as a multiset with its
 * probability. Built once, on first use: 6^5 = 7776 throws at the most.
 */
let outcomeTable: [Key, number][][] | null = null

function outcomes(m: number): [Key, number][] {
  if (!outcomeTable) {
    outcomeTable = []
    for (let n = 0; n <= DICE; n++) {
      const tally = new Map<Key, number>()
      const throws = FACES ** n
      for (let t = 0; t < throws; t++) {
        let key = 0
        let x = t
        for (let k = 0; k < n; k++) {
          key += DIGIT[(x % FACES) + 1]
          x = Math.floor(x / FACES)
        }
        tally.set(key, (tally.get(key) ?? 0) + 1)
      }
      outcomeTable.push([...tally].map(([key, count]) => [key, count / throws]))
    }
  }
  return outcomeTable[m]
}

/**
 * Every value Hard works out depends only on which boxes are open, never on
 * the dice showing, so the tables are kept per set of open boxes: the second
 * decision of a turn, and every later turn with the same boxes open, reuses
 * them. The cache is cleared when it grows, which bounds its memory.
 */
interface Tables {
  readonly finalMemo: Map<Key, number>
  readonly lastRollMemo: Map<Key, number>
  readonly middleMemo: Map<Key, number>
  readonly firstRollMemo: Map<Key, number>
}

const MAX_TABLES = 64
const tables = new Map<string, Tables>()

function tablesFor(open: readonly Box[]): Tables {
  const id = [...open].sort().join(',')
  let found = tables.get(id)
  if (!found) {
    if (tables.size >= MAX_TABLES) tables.clear()
    found = {
      finalMemo: new Map(),
      lastRollMemo: new Map(),
      middleMemo: new Map(),
      firstRollMemo: new Map(),
    }
    tables.set(id, found)
  }
  return found
}

/**
 * Which dice Hard keeps before its next roll, as a bitmask over die
 * positions. The value of a final five dice is the best open box against par;
 * with two rolls left, the value of each intermediate five is itself the best
 * keep for the last roll. Every keep is weighed exactly, and memoised by
 * multiset, so the work is bounded — a few thousand small sums — and the same
 * sheet and dice always give the same answer. Keeping all five wins ties, so
 * Hard stops early whenever rolling on cannot help.
 */
export function hardKeep(
  dice: readonly number[],
  rollsUsed: number,
  open: readonly Box[],
): number {
  const { finalMemo, lastRollMemo, middleMemo, firstRollMemo } = tablesFor(open)
  const finalValue = (key: Key) => {
    let value = finalMemo.get(key)
    if (value === undefined) {
      const faces = facesOf(key)
      value = -Infinity
      for (const box of open) {
        value = Math.max(value, score(box, faces) - PAR[box])
      }
      finalMemo.set(key, value)
    }
    return value
  }

  type Value = (key: Key) => number
  const expectation = (
    kept: Key,
    count: number,
    value: Value,
    memo: Map<Key, number>,
  ) => {
    let e = memo.get(kept)
    if (e === undefined) {
      e = 0
      for (const [rolled, p] of outcomes(DICE - count)) {
        e += p * value(kept + rolled)
      }
      memo.set(kept, e)
    }
    return e
  }

  const bestKeep = (
    faces: readonly number[],
    value: Value,
    memo: Map<Key, number>,
  ) => {
    let best = -Infinity
    let mask = (1 << DICE) - 1
    for (let m = (1 << DICE) - 1; m >= 0; m--) {
      let kept = 0
      let count = 0
      for (let i = 0; i < DICE; i++) {
        if (m & (1 << i)) {
          kept += DIGIT[faces[i]]
          count++
        }
      }
      const e = expectation(kept, count, value, memo)
      if (e > best + 1e-9) {
        best = e
        mask = m
      }
    }
    return { mask, value: best }
  }

  if (rollsUsed >= MAX_ROLLS - 1) {
    return bestKeep(dice, finalValue, lastRollMemo).mask
  }
  const middleValue = (key: Key) => {
    let value = middleMemo.get(key)
    if (value === undefined) {
      value = bestKeep(facesOf(key), finalValue, lastRollMemo).value
      middleMemo.set(key, value)
    }
    return value
  }
  return bestKeep(dice, middleValue, firstRollMemo).mask
}

/**
 * What a computer seat does with the dice showing: score a box, or hold some
 * dice and roll the rest. Only called after the turn's first roll, which is
 * the same for every level.
 */
export function decide(game: Game, level: Difficulty, rng: Rng): Decision {
  const dice = game.dice
  const open = openBoxes(game.sheets[game.turn])
  if (level === 'very-easy') return { kind: 'score', box: pick(open, rng) }

  const usePar = level !== 'easy'
  const scoreBest: Decision = {
    kind: 'score',
    box: bestBox(dice, open, usePar),
  }
  if (game.rolls >= MAX_ROLLS) return scoreBest

  let hold: boolean[]
  if (level === 'hard') {
    const mask = hardKeep(dice, game.rolls, open)
    hold = dice.map((_, i) => Boolean(mask & (1 << i)))
  } else if (level === 'medium') {
    if (madeHand(dice, open)) return scoreBest
    hold = mediumHold(dice, open)
  } else {
    const face = commonFace(dice)
    hold = dice.map((d) => d === face)
  }
  // Keeping everything is the same as stopping.
  return hold.every(Boolean) ? scoreBest : { kind: 'roll', hold }
}

/**
 * One visible step of a computer seat's turn, for the component to play out
 * with a pause between each: the opening roll, then either a box scored, or a
 * change of holds followed — on the next step — by the roll itself. Holding
 * and rolling are separate steps so a person watching sees what was kept.
 */
export function computerStep(game: Game, level: Difficulty, rng: Rng): Game {
  if (game.rolls === 0) return roll(game, rollFaces(rng))
  const decision = decide(game, level, rng)
  if (decision.kind === 'score') return choose(game, decision.box)
  const changed = decision.hold.some((h, i) => h !== game.held[i])
  if (changed) return setHolds(game, decision.hold)
  return roll(game, rollFaces(rng))
}
