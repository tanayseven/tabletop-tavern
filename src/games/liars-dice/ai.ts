import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  countIn,
  FACES,
  smallestRaises,
  totalDice,
  type Bid,
  type Face,
  type Game,
  type Seat,
} from './game'

export type { Difficulty, Rng } from '../shared/difficulty'

/**
 * Hard is described as strong but beatable, never as unbeatable: this is a
 * game of hidden dice and bluffing, unlike Tic Tac Toe, whose Hard can promise
 * a draw. docs/liars-dice.html says so explicitly.
 */
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Bids at random, and sometimes calls "Liar!" for no reason.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Counts its own dice and calls out obvious overbids.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Weighs the odds, and believes what other players bid.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb: 'Weighs raising against calling. Strong, but a bluff can beat it.',
  },
]

export type Action =
  { readonly kind: 'bid'; readonly bid: Bid } | { readonly kind: 'liar' }

const LIAR: Action = { kind: 'liar' }

/** Very Easy calls "Liar!" this often, whatever the bid. */
const RANDOM_CALL_CHANCE = 0.25
/** Easy calls once a bid is this many dice over what it expects. */
const EASY_OVERBID_MARGIN = 1.5
/** Medium calls a bid it rates less likely than this. */
const MEDIUM_CALL_BELOW = 0.4
/** Medium and Hard open at the highest quantity at least this likely. */
const OPENING_CONFIDENCE = 0.6

/** Chance that one unseen die counts toward a bid on `face`. */
function perDie(face: Face): number {
  // Twos to sixes: the face itself or a wild one. Ones: only ones.
  return face === 1 ? 1 / 6 : 1 / 3
}

function choose(n: number, k: number): number {
  let result = 1
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i
  return result
}

/**
 * Probability of at least `k` successes in `n` trials of chance `p`. At most
 * twenty dice are ever in play, so this is a couple of dozen terms.
 */
export function atLeast(n: number, k: number, p: number): number {
  if (k <= 0) return 1
  if (k > n) return 0
  let sum = 0
  for (let i = k; i <= n; i++) {
    sum += choose(n, i) * p ** i * (1 - p) ** (n - i)
  }
  return sum
}

/**
 * How many other players' latest bids this round named `face`. Medium and
 * Hard take each such bid as one die of that face in the bidder's cup — the
 * belief a confident bluff exploits.
 */
function hints(game: Game, seat: Seat, face: Face): number {
  return game.latest.filter(
    (bid, other) => other !== seat && bid !== null && bid.face === face,
  ).length
}

/**
 * How likely `bid` is to be true, seen from `seat`: its own dice are known,
 * every other die is a fresh roll. `readBids` also counts the hints above.
 */
export function chanceOf(
  game: Game,
  seat: Seat,
  bid: Bid,
  readBids: boolean,
): number {
  const own = game.dice[seat]
  let unseen = totalDice(game) - own.length
  let need = bid.quantity - countIn(own, bid.face)
  if (readBids) {
    const read = Math.min(hints(game, seat, bid.face), unseen)
    need -= read
    unseen -= read
  }
  return atLeast(unseen, need, perDie(bid.face))
}

function veryEasy(game: Game, raises: Bid[], rng: Rng): Action {
  if (game.bid !== null && rng() < RANDOM_CALL_CHANCE) return LIAR
  return { kind: 'bid', bid: pick(raises, rng) }
}

function easy(game: Game, seat: Seat, raises: Bid[], rng: Rng): Action {
  const own = game.dice[seat]
  if (game.bid !== null) {
    const unseen = totalDice(game) - own.length
    const expected =
      countIn(own, game.bid.face) + unseen * perDie(game.bid.face)
    if (game.bid.quantity > expected + EASY_OVERBID_MARGIN) return LIAR
  }
  // The smallest raise on whichever face it holds most of.
  const best = Math.max(...raises.map((bid) => countIn(own, bid.face)))
  const favourites = raises.filter((bid) => countIn(own, bid.face) === best)
  return { kind: 'bid', bid: pick(favourites, rng) }
}

/**
 * Medium and Hard's opening bid: for each face, the highest quantity still at
 * least 60% likely; the highest of those wins, then the face it holds most of,
 * then the higher face. Never less than one.
 */
function openingBid(game: Game, seat: Seat): Bid {
  const diceInPlay = totalDice(game)
  const own = game.dice[seat]
  let best: { bid: Bid; held: number } | null = null
  for (const face of FACES) {
    if (face === 1) continue
    let quantity = 1
    while (
      quantity < diceInPlay &&
      chanceOf(game, seat, { quantity: quantity + 1, face }, true) >=
        OPENING_CONFIDENCE
    ) {
      quantity += 1
    }
    const held = countIn(own, face)
    if (
      best === null ||
      quantity > best.bid.quantity ||
      (quantity === best.bid.quantity && held >= best.held)
    ) {
      best = { bid: { quantity, face }, held }
    }
  }
  // Faces 2..6 always yield a candidate, so `best` is set.
  return best!.bid
}

/** The smallest raise most likely to be true; ties go to the higher face. */
function likeliestRaise(
  game: Game,
  seat: Seat,
  raises: Bid[],
): { bid: Bid; chance: number } {
  let best = raises[0]
  let bestChance = -1
  for (const bid of raises) {
    const chance = chanceOf(game, seat, bid, true)
    // `raises` is in face order, so >= lets a later (higher) face win a tie.
    if (chance >= bestChance - 1e-9) {
      best = bid
      bestChance = Math.max(chance, bestChance)
    }
  }
  return { bid: best, chance: bestChance }
}

/**
 * What the player to move does. Every level sees only its own dice and the
 * bids made; none of them ever reads another cup. Very Easy and Easy use `rng`
 * to break ties; Medium and Hard are fully deterministic.
 *
 * The work is bounded by six candidate bids and twenty dice, so a move is
 * instant and never freezes the UI.
 */
export function chooseAction(
  game: Game,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Action {
  const seat = game.turn
  const raises = smallestRaises(game)
  // With no legal raise left, calling is the only move there is.
  if (raises.length === 0) return LIAR

  switch (difficulty) {
    case 'very-easy':
      return veryEasy(game, raises, rng)
    case 'easy':
      return easy(game, seat, raises, rng)
    case 'medium':
    case 'hard': {
      if (game.bid === null) {
        return { kind: 'bid', bid: openingBid(game, seat) }
      }
      const current = chanceOf(game, seat, game.bid, true)
      const raise = likeliestRaise(game, seat, raises)
      const call =
        difficulty === 'medium'
          ? current < MEDIUM_CALL_BELOW
          : // Hard weighs the two: call when the challenge is likelier to win
            // than its best raise is to be true.
            1 - current > raise.chance
      return call ? LIAR : { kind: 'bid', bid: raise.bid }
    }
  }
}
