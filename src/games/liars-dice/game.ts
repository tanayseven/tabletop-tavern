import type { Rng } from '../shared/difficulty'

/**
 * Liar's Dice rules, with no knowledge of how they are drawn.
 *
 * Every function here is pure: a game is never mutated, only replaced, so the
 * component can hold one in `$state.raw` and tests can keep the position they
 * started from. Anything random takes an `Rng`.
 *
 * The rules are the South American style with ones wild, as docs/liars-dice.html
 * describes them; the exact call and the last-die round are out of scope.
 */

/** Seats round the table: You, Computer A, Computer B, Computer C. */
export type Seat = 0 | 1 | 2 | 3
export type PlayerCount = 2 | 3 | 4
export type Face = 1 | 2 | 3 | 4 | 5 | 6

export const ALL_SEATS: readonly Seat[] = [0, 1, 2, 3]
export const FACES: readonly Face[] = [1, 2, 3, 4, 5, 6]
export const DICE_PER_PLAYER = 5

/** The seat the person always sits in. */
export const PERSON: Seat = 0

export interface Bid {
  readonly quantity: number
  readonly face: Face
}

export interface PlacedBid extends Bid {
  readonly by: Seat
}

/** How the dice were counted when a bid was challenged. */
export interface Tally {
  /** Dice showing the bid's face itself. */
  readonly face: number
  /** Wild ones counted on top; always 0 for a bid on ones. */
  readonly ones: number
  readonly total: number
}

export interface Reveal {
  readonly bid: PlacedBid
  readonly challenger: Seat
  readonly tally: Tally
  /** The count met the bid, so the challenger was the one wrong. */
  readonly stands: boolean
  readonly loser: Seat
  /** The loser's last die went, and they are out. */
  readonly out: boolean
}

/**
 * `bidding` until someone calls "Liar!", then `reveal` until the person
 * presses Next round; `over` once one player is left, or the person is out.
 */
export type Phase = 'bidding' | 'reveal' | 'over'

export interface Game {
  readonly players: PlayerCount
  /** Dice each seat has left; seats beyond `players` are always 0. */
  readonly counts: readonly number[]
  /**
   * This round's dice per seat, ascending. During a reveal they are the dice
   * that were rolled, including the one just lost, so the count can be read.
   */
  readonly dice: readonly (readonly Face[])[]
  /** The bid to beat, or `null` before the round's opening bid. */
  readonly bid: PlacedBid | null
  /** Each seat's latest bid this round, shown in its row. */
  readonly latest: readonly (Bid | null)[]
  readonly turn: Seat
  readonly phase: Phase
  readonly reveal: Reveal | null
  /** The last player with dice, once the game is over that way. */
  readonly winner: Seat | null
  /**
   * The seat whose last die ends the game at once (the person), or `null` to
   * play on to a single winner, which is how computer-only games are run.
   */
  readonly person: Seat | null
}

export function rollDie(rng: Rng): Face {
  return (1 + Math.min(5, Math.floor(rng() * 6))) as Face
}

function sorted(dice: readonly Face[]): Face[] {
  return [...dice].sort((a, b) => a - b)
}

function rollHands(counts: readonly number[], rng: Rng): Face[][] {
  return counts.map((count) =>
    sorted(Array.from({ length: count }, () => rollDie(rng))),
  )
}

export function seatsFor(players: PlayerCount): readonly Seat[] {
  return ALL_SEATS.slice(0, players)
}

export function totalDice(game: Game): number {
  return game.counts.reduce((sum, count) => sum + count, 0)
}

/** Seats still holding dice, in seat order. */
export function seatsIn(game: Game): Seat[] {
  return seatsFor(game.players).filter((seat) => game.counts[seat] > 0)
}

/** The next seat clockwise from `from` that still has dice. */
export function nextSeat(game: Game, from: Seat): Seat {
  for (let step = 1; step <= game.players; step++) {
    const seat = ((from + step) % game.players) as Seat
    if (game.counts[seat] > 0) return seat
  }
  return from
}

interface NewGameOptions {
  /** Defaults to five dice each; tests pass fewer to set up a late position. */
  counts?: readonly number[]
  /** Defaults to the person's seat. */
  person?: Seat | null
}

/** A fresh game with everyone's first round already rolled. */
export function newGame(
  players: PlayerCount,
  first: Seat,
  rng: Rng = Math.random,
  options: NewGameOptions = {},
): Game {
  const counts = ALL_SEATS.map((seat) =>
    seat < players ? (options.counts?.[seat] ?? DICE_PER_PLAYER) : 0,
  )
  return withHands(players, first, rollHands(counts, rng), options.person)
}

/**
 * A round in progress with exactly these dice, no bid yet and `first` to
 * open. How the tests set up a fixed position; also what `newGame` builds on.
 */
export function withHands(
  players: PlayerCount,
  first: Seat,
  hands: readonly (readonly number[])[],
  person: Seat | null = PERSON,
): Game {
  const dice = ALL_SEATS.map((seat) =>
    seat < players ? sorted((hands[seat] ?? []) as Face[]) : [],
  )
  return {
    players,
    counts: dice.map((hand) => hand.length),
    dice,
    bid: null,
    latest: ALL_SEATS.map(() => null),
    turn: first,
    phase: 'bidding',
    reveal: null,
    winner: null,
    person,
  }
}

/** True when die `value` counts toward a bid on `face`: ones are wild. */
export function matchesFace(value: Face, face: Face): boolean {
  return value === face || (face !== 1 && value === 1)
}

/** How many of `dice` count toward a bid on `face`. */
export function countIn(dice: readonly Face[], face: Face): number {
  return dice.filter((value) => matchesFace(value, face)).length
}

/** Every die on the table counted toward a bid on `face`. */
export function tally(dice: readonly (readonly Face[])[], face: Face): Tally {
  let ofFace = 0
  let ones = 0
  for (const hand of dice) {
    for (const value of hand) {
      if (value === face) ofFace += 1
      else if (value === 1 && face !== 1) ones += 1
    }
  }
  return { face: ofFace, ones, total: ofFace + ones }
}

/**
 * Why `bid` may not follow `previous`, or `null` when it may. The reasons are
 * written for the person, and shown under the bid controls.
 */
export function bidProblem(
  previous: Bid | null,
  bid: Bid,
  diceInPlay: number,
): string | null {
  const { quantity, face } = bid
  if (quantity < 1) return 'A bid needs at least one die.'
  if (quantity > diceInPlay) return `There are only ${diceInPlay} dice in play.`
  if (previous === null) {
    return face === 1 ? "The opening bid of a round can't be on ones." : null
  }
  if (previous.face !== 1) {
    if (face === 1) {
      const need = Math.ceil(previous.quantity / 2)
      return quantity >= need
        ? null
        : `Switching to ones needs at least ${need}.`
    }
    if (
      quantity > previous.quantity ||
      (quantity === previous.quantity && face > previous.face)
    ) {
      return null
    }
    return `Raise the quantity, or keep ${previous.quantity} and name a higher face.`
  }
  if (face === 1) {
    return quantity > previous.quantity
      ? null
      : `A bid on ones must be more than ${previous.quantity}.`
  }
  const need = 2 * previous.quantity + 1
  return quantity >= need
    ? null
    : `Switching away from ones needs at least ${need}.`
}

export function isLegalBid(
  previous: Bid | null,
  bid: Bid,
  diceInPlay: number,
): boolean {
  return bidProblem(previous, bid, diceInPlay) === null
}

/**
 * The smallest legal quantity on `face` after `previous`, or `null` when no
 * bid on that face is possible at all.
 */
export function minRaise(
  previous: Bid | null,
  face: Face,
  diceInPlay: number,
): number | null {
  let quantity: number | null
  if (previous === null) quantity = face === 1 ? null : 1
  else if (previous.face !== 1) {
    if (face === 1) quantity = Math.ceil(previous.quantity / 2)
    else if (face > previous.face) quantity = previous.quantity
    else quantity = previous.quantity + 1
  } else {
    quantity = face === 1 ? previous.quantity + 1 : 2 * previous.quantity + 1
  }
  return quantity !== null && quantity <= diceInPlay ? quantity : null
}

/** The smallest legal bid on every face that has one, in face order. */
export function smallestRaises(game: Game): Bid[] {
  const diceInPlay = totalDice(game)
  const bids: Bid[] = []
  for (const face of FACES) {
    const quantity = minRaise(game.bid, face, diceInPlay)
    if (quantity !== null) bids.push({ quantity, face })
  }
  return bids
}

/** False when every higher bid would need more dice than are in play. */
export function canRaise(game: Game): boolean {
  return smallestRaises(game).length > 0
}

/** True when the player to move may call "Liar!": there is a bid to call. */
export function canCallLiar(game: Game): boolean {
  return game.phase === 'bidding' && game.bid !== null
}

/**
 * The player to move bids. Returns the same game, unchanged, if the bid is not
 * legal — the same convention as the other games' `play`.
 */
export function placeBid(game: Game, bid: Bid): Game {
  if (game.phase !== 'bidding') return game
  if (!isLegalBid(game.bid, bid, totalDice(game))) return game
  const placed: PlacedBid = {
    quantity: bid.quantity,
    face: bid.face,
    by: game.turn,
  }
  const latest = [...game.latest]
  latest[game.turn] = { quantity: bid.quantity, face: bid.face }
  return {
    ...game,
    bid: placed,
    latest,
    turn: nextSeat(game, game.turn),
  }
}

/**
 * The player to move calls "Liar!" on the bid just made. Every die is
 * revealed and counted; whoever was wrong loses one. Returns the same game if
 * there is no bid to call.
 */
export function callLiar(game: Game): Game {
  if (!canCallLiar(game) || game.bid === null) return game
  const bid = game.bid
  const challenger = game.turn
  const count = tally(game.dice, bid.face)
  // An exactly-met bid stands.
  const stands = count.total >= bid.quantity
  const loser = stands ? challenger : bid.by
  const remaining = [...game.counts]
  remaining[loser] -= 1
  const out = remaining[loser] === 0

  const after: Game = {
    ...game,
    counts: remaining,
    reveal: { bid, challenger, tally: count, stands, loser, out },
    phase: 'reveal',
  }
  const left = seatsIn(after)
  if (left.length === 1) {
    return { ...after, phase: 'over', winner: left[0] }
  }
  if (game.person !== null && remaining[game.person] === 0) {
    // The person is out: the computers' remaining contest is not played out.
    return { ...after, phase: 'over', winner: null }
  }
  return after
}

/**
 * Starts the next round once a reveal has been read: everyone still in
 * re-rolls, and the player who lost a die bids first — or, if that was their
 * last, the next player still in after them.
 */
export function nextRound(game: Game, rng: Rng = Math.random): Game {
  if (game.phase !== 'reveal' || game.reveal === null) return game
  const loser = game.reveal.loser
  const turn = game.counts[loser] > 0 ? loser : nextSeat(game, loser)
  return {
    ...game,
    dice: rollHands(game.counts, rng),
    bid: null,
    latest: ALL_SEATS.map(() => null),
    turn,
    phase: 'bidding',
    reveal: null,
  }
}

/**
 * The person's finishing place once the game is over: 1st if they won,
 * otherwise one more than the number of players still holding dice.
 */
export function placing(game: Game): number | null {
  if (game.phase !== 'over' || game.person === null) return null
  if (game.winner === game.person) return 1
  return seatsIn(game).length + 1
}

export interface OpeningRoll {
  readonly first: Seat
  /** Every round of rolls, the first with everyone and later ones only the tied. */
  readonly rounds: readonly (readonly { seat: Seat; roll: Face }[])[]
}

/** Enough for any fair die; the cap only keeps a constant test rng finite. */
const MAX_OPENING_ROUNDS = 10

/**
 * Every player rolls one die in the open and the highest bids first. Players
 * tied for highest roll again, and only they do, until one is ahead. These dice
 * are not part of anyone's hand.
 */
export function openingRoll(
  players: PlayerCount,
  rng: Rng = Math.random,
): OpeningRoll {
  let contenders: Seat[] = [...seatsFor(players)]
  const rounds: { seat: Seat; roll: Face }[][] = []
  while (rounds.length < MAX_OPENING_ROUNDS) {
    const rolls = contenders.map((seat) => ({ seat, roll: rollDie(rng) }))
    rounds.push(rolls)
    const best = Math.max(...rolls.map((r) => r.roll))
    contenders = rolls.filter((r) => r.roll === best).map((r) => r.seat)
    if (contenders.length === 1) break
  }
  return { first: contenders[0], rounds }
}
