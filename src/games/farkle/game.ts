import type { Rng } from '../shared/difficulty'

/**
 * Farkle's rules, with no knowledge of the screen: scoring, the shape of a
 * turn, and the final-turn ending. Every function returns a new game rather
 * than changing the one it was given, and returns the *same* reference for an
 * illegal action, so callers can detect a no-op without repeating the guards.
 *
 * Randomness only ever enters through `roll`, which takes an `Rng`; `rollFaces`
 * is the same action with the faces handed in, which is what the tests (and
 * the doc's scripted test cases) use.
 */

export type Face = 1 | 2 | 3 | 4 | 5 | 6

/**
 * Seat 0 always rolls first. The coin toss decides which *person* sits there,
 * which is the component's business, not the rules'.
 */
export type Seat = 0 | 1

export const DICE = 6
export const TARGET = 10_000

/**
 * - `free`: in the latest roll and not chosen (or, between turns, just
 *   showing the last faces rolled).
 * - `chosen`: in the latest roll and tapped to set aside; can be put back.
 * - `aside`: set aside from an earlier roll this turn; out of play.
 */
export type DieState = 'free' | 'chosen' | 'aside'

export interface Die {
  /** `null` before the first roll of the game. */
  readonly face: Face | null
  readonly state: DieState
}

/**
 * - `roll`: a turn is about to start; the only action is to roll all six.
 * - `choose`: a scoring roll is on the table and a set must be chosen before
 *   rolling on or banking.
 * - `over`: the final turn has been played.
 */
export type Phase = 'roll' | 'choose' | 'over'

/** What just happened, which is what the status line reports. */
export type Event =
  | { readonly kind: 'start' }
  | {
      readonly kind: 'rolled'
      readonly seat: Seat
      readonly faces: readonly Face[]
      /** Every die had been set aside, so all six rolled again. */
      readonly hot: boolean
    }
  | {
      readonly kind: 'farkle'
      readonly seat: Seat
      readonly faces: readonly Face[]
      /** The turn total thrown away; 0 on a turn's first roll. */
      readonly lost: number
    }
  | { readonly kind: 'banked'; readonly seat: Seat; readonly points: number }

export interface Game {
  readonly scores: readonly [number, number]
  readonly turn: Seat
  readonly dice: readonly Die[]
  /** Points set aside earlier this turn, not counting the current choice. */
  readonly turnTotal: number
  readonly phase: Phase
  /**
   * The seat that banked to the target first. Once set, the turn in play is
   * the other seat's final one, and whatever ends it ends the game.
   */
  readonly leader: Seat | null
  readonly last: Event
}

export type Outcome =
  | { readonly kind: 'in-progress' }
  | { readonly kind: 'won'; readonly winner: Seat }
  | { readonly kind: 'draw' }

export function other(seat: Seat): Seat {
  return seat === 0 ? 1 : 0
}

function blankDice(): Die[] {
  return Array.from({ length: DICE }, () => ({ face: null, state: 'free' }))
}

/** A new game, seat 0 to roll, both scores at zero. */
export function newGame(): Game {
  return {
    scores: [0, 0],
    turn: 0,
    dice: blankDice(),
    turnTotal: 0,
    phase: 'roll',
    leader: null,
    last: { kind: 'start' },
  }
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

function countsOf(faces: readonly Face[]): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0] // index by face; 0 unused
  for (const face of faces) counts[face] += 1
  return counts
}

/** Fixed scores for n of a kind, n >= 3. */
function ofAKind(face: number, n: number): number {
  if (n === 3) return face === 1 ? 1000 : face * 100
  if (n === 4) return 1000
  if (n === 5) return 2000
  return 3000
}

/**
 * The combinations that need all six dice of one roll: a straight, three
 * pairs, four of a kind with a pair, and two triplets. Six of a kind is left
 * to `ofAKind`, which already scores it higher than any of these.
 */
function sixDiceScore(faces: readonly Face[]): number | null {
  if (faces.length !== DICE) return null
  const groups = countsOf(faces)
    .slice(1)
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
    .join(',')
  if (groups === '1,1,1,1,1,1') return 1500 // straight
  if (groups === '3,3') return 2500 // two triplets
  if (groups === '2,2,2' || groups === '2,4') return 1500 // pairs; 4 + pair
  return null
}

/** Best score for the dice left in `counts`, all of them used; null if not. */
function bestPartition(counts: number[]): number | null {
  const face = counts.findIndex((n, i) => i > 0 && n > 0)
  if (face === -1) return 0

  // Take the lowest face still present and try every way to account for it:
  // as part of a group of three or more, or (1s and 5s only) as a single.
  // Every die has to land somewhere, so if none of these works, nothing does.
  let best: number | null = null
  const n = counts[face]
  for (let size = 3; size <= n; size++) {
    counts[face] -= size
    const rest = bestPartition(counts)
    counts[face] += size
    if (rest !== null) best = Math.max(best ?? 0, rest + ofAKind(face, size))
  }
  if (face === 1 || face === 5) {
    counts[face] -= 1
    const rest = bestPartition(counts)
    counts[face] += 1
    if (rest !== null) {
      best = Math.max(best ?? 0, rest + (face === 1 ? 100 : 50))
    }
  }
  return best
}

/**
 * What a set of dice chosen from one roll is worth, counted whichever way
 * gives the most points — or `null` when it isn't a scoring set, because some
 * die can't be part of any combination (a lone 2, say). Empty is not a set.
 */
export function scoreSet(faces: readonly Face[]): number | null {
  if (faces.length === 0) return null
  const general = bestPartition(countsOf(faces))
  const six = sixDiceScore(faces)
  if (general === null) return six
  if (six === null) return general
  return Math.max(general, six)
}

/** True when a whole six-dice combination is what makes `faces` score. */
export function isSixDiceCombination(faces: readonly Face[]): boolean {
  if (faces.length !== DICE) return false
  const six = sixDiceScore(faces)
  return six !== null && six >= (bestPartition(countsOf(faces)) ?? 0)
}

/** True when some die in a roll could be set aside. A roll without is a farkle. */
export function hasScore(faces: readonly Face[]): boolean {
  const counts = countsOf(faces)
  if (counts[1] > 0 || counts[5] > 0) return true
  if (counts.some((n) => n >= 3)) return true
  return sixDiceScore(faces) !== null
}

/**
 * Every scoring set that can be chosen from `faces`, as index lists into it.
 * At most 63 subsets of six dice, so this is cheap enough for the computer
 * players to call on every decision.
 */
export function scoringSubsets(faces: readonly Face[]): number[][] {
  const sets: number[][] = []
  for (let mask = 1; mask < 1 << faces.length; mask++) {
    const indices = faces.map((_, i) => i).filter((i) => mask & (1 << i))
    if (scoreSet(indices.map((i) => faces[i])) !== null) sets.push(indices)
  }
  return sets
}

/**
 * The largest scoring set in `faces` — "every scoring die" — breaking ties by
 * score. `null` for a farkle.
 */
export function allScoring(faces: readonly Face[]): number[] | null {
  let best: number[] | null = null
  let bestScore = -1
  for (const set of scoringSubsets(faces)) {
    const score = scoreSet(set.map((i) => faces[i]))!
    if (
      best === null ||
      set.length > best.length ||
      (set.length === best.length && score > bestScore)
    ) {
      best = set
      bestScore = score
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Reading a game
// ---------------------------------------------------------------------------

/** Indices of the dice in the latest roll still on the table. */
export function rollIndices(game: Game): number[] {
  return game.dice
    .map((die, i) => (die.state === 'aside' ? -1 : i))
    .filter((i) => i >= 0)
}

/** The faces of the latest roll, in tray order. */
export function rolledFaces(game: Game): Face[] {
  return rollIndices(game).map((i) => game.dice[i].face as Face)
}

export function chosenIndices(game: Game): number[] {
  return game.dice
    .map((die, i) => (die.state === 'chosen' ? i : -1))
    .filter((i) => i >= 0)
}

/** The current choice's value; `null` when nothing or a non-scoring set is chosen. */
export function choiceScore(game: Game): number | null {
  if (game.phase !== 'choose') return null
  return scoreSet(chosenIndices(game).map((i) => game.dice[i].face as Face))
}

/** Roll and Bank both need a scoring set chosen from the latest roll. */
export function canContinue(game: Game): boolean {
  return choiceScore(game) !== null
}

/**
 * How many dice the next roll would use: all six at the start of a turn or
 * after hot dice, otherwise whatever the current choice leaves.
 */
export function nextRollSize(game: Game): number {
  if (game.phase !== 'choose') return DICE
  const left = game.dice.filter((die) => die.state === 'free').length
  return left === 0 ? DICE : left
}

/** True when the current choice sets aside every die that was rolled. */
export function isHotDice(game: Game): boolean {
  return (
    game.phase === 'choose' &&
    chosenIndices(game).length > 0 &&
    game.dice.every((die) => die.state !== 'free')
  )
}

/** True during the trailing seat's one final turn. */
export function isFinalTurn(game: Game): boolean {
  return game.leader !== null && game.phase !== 'over'
}

export function outcome(game: Game): Outcome {
  if (game.phase !== 'over') return { kind: 'in-progress' }
  const [a, b] = game.scores
  if (a === b) return { kind: 'draw' }
  return { kind: 'won', winner: a > b ? 0 : 1 }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Chooses a die from the latest roll, or puts a chosen one back. */
export function toggle(game: Game, index: number): Game {
  if (game.phase !== 'choose') return game
  const die = game.dice[index]
  if (!die || die.state === 'aside') return game
  const dice = [...game.dice]
  dice[index] = { ...die, state: die.state === 'chosen' ? 'free' : 'chosen' }
  return { ...game, dice }
}

/**
 * Makes exactly `indices` the current choice — what a computer player does in
 * one go where a person taps die by die. Illegal indices make it a no-op.
 */
export function choose(game: Game, indices: readonly number[]): Game {
  if (game.phase !== 'choose') return game
  if (indices.some((i) => game.dice[i]?.state === 'aside' || !game.dice[i])) {
    return game
  }
  const dice = game.dice.map((die, i): Die =>
    die.state === 'aside'
      ? die
      : { ...die, state: indices.includes(i) ? 'chosen' : 'free' },
  )
  return { ...game, dice }
}

/** Ends the current turn, which ends the game if it was the final one. */
function endTurn(game: Game, scores: [number, number], last: Event): Game {
  // Between turns every die shows plain, so the next player's tray doesn't
  // carry "aside" marks left over from someone else's turn.
  const dice = game.dice.map((die): Die => ({ ...die, state: 'free' }))
  const base = { ...game, scores, dice, turnTotal: 0, last }

  if (game.leader !== null) return { ...base, phase: 'over' }

  const reached = scores[game.turn] >= TARGET
  return {
    ...base,
    phase: 'roll',
    turn: other(game.turn),
    leader: reached ? game.turn : null,
  }
}

/** How many dice `roll` would throw right now, or 0 if it can't. */
export function diceToRoll(game: Game): number {
  if (game.phase === 'roll') return DICE
  if (game.phase === 'choose' && canContinue(game)) return nextRollSize(game)
  return 0
}

/**
 * Rolls on with exactly these faces for the dice being thrown — six at the
 * start of a turn or after hot dice, otherwise one per die left. Any other
 * length, or a game where rolling isn't allowed, is a no-op.
 */
export function rollFaces(game: Game, faces: readonly Face[]): Game {
  const count = diceToRoll(game)
  if (count === 0 || faces.length !== count) return game

  let turnTotal = game.turnTotal
  let dice: Die[]
  let hot = false

  if (game.phase === 'roll') {
    turnTotal = 0
    dice = faces.map((face) => ({ face, state: 'free' }))
  } else {
    turnTotal += choiceScore(game)!
    hot = isHotDice(game)
    // Chosen dice go aside; the rest are thrown. After hot dice, all of them.
    const settled = game.dice.map((die): Die =>
      hot
        ? { ...die, state: 'free' }
        : die.state === 'chosen'
          ? { ...die, state: 'aside' }
          : die,
    )
    let next = 0
    dice = settled.map((die) =>
      die.state === 'free' ? { face: faces[next++], state: 'free' } : die,
    )
  }

  const seat = game.turn
  if (!hasScore(faces)) {
    const farkled = { ...game, dice }
    return endTurn(farkled, [...game.scores] as [number, number], {
      kind: 'farkle',
      seat,
      faces: [...faces],
      lost: turnTotal,
    })
  }

  return {
    ...game,
    dice,
    turnTotal,
    phase: 'choose',
    last: { kind: 'rolled', seat, faces: [...faces], hot },
  }
}

export function rollDie(rng: Rng): Face {
  return Math.min(DICE, 1 + Math.floor(rng() * DICE)) as Face
}

/** Rolls on (or starts the turn), drawing the faces from `rng`. */
export function roll(game: Game, rng: Rng): Game {
  const count = diceToRoll(game)
  if (count === 0) return game
  return rollFaces(
    game,
    Array.from({ length: count }, () => rollDie(rng)),
  )
}

/** Adds the turn total and the current choice to the score; the turn passes. */
export function bank(game: Game): Game {
  const chosen = choiceScore(game)
  if (chosen === null) return game
  const points = game.turnTotal + chosen
  const scores = [...game.scores] as [number, number]
  scores[game.turn] += points
  return endTurn(game, scores, { kind: 'banked', seat: game.turn, points })
}

/**
 * Builds a game in the middle of a turn, for tests and scripted positions:
 * `faces` is the latest roll, and `aside` the faces set aside earlier this
 * turn (which fill the tray from the left).
 */
export function gameOf(spec: {
  faces: readonly Face[]
  aside?: readonly Face[]
  turnTotal?: number
  scores?: readonly [number, number]
  turn?: Seat
  leader?: Seat | null
}): Game {
  const aside = spec.aside ?? []
  if (aside.length + spec.faces.length !== DICE) {
    throw new Error('a tray holds exactly six dice')
  }
  const turn = spec.turn ?? 0
  return {
    scores: spec.scores ?? [0, 0],
    turn,
    dice: [
      ...aside.map((face): Die => ({ face, state: 'aside' })),
      ...spec.faces.map((face): Die => ({ face, state: 'free' })),
    ],
    turnTotal: spec.turnTotal ?? 0,
    phase: 'choose',
    leader: spec.leader ?? null,
    last: { kind: 'rolled', seat: turn, faces: [...spec.faces], hot: false },
  }
}
