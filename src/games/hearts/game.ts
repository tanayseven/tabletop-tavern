import type { Rng } from '../shared/difficulty'
import {
  DECK,
  shortName,
  shuffle,
  sortHand,
  SUIT_NAMES,
  suitOf,
  rankOf,
  type Card,
} from './cards'

/**
 * The rules of Hearts, as pure functions over an immutable game. Nothing here
 * knows about the screen or the timers that pace the computer players.
 *
 * Seats go clockwise from yours: You (south), West, North, East. "Left" is the
 * next seat to play, so passing left is to West, right to East and across to
 * North.
 */

export type Seat = 0 | 1 | 2 | 3

export const SEATS: readonly Seat[] = [0, 1, 2, 3]
export const YOU: Seat = 0
export const SEAT_NAMES = ['You', 'West', 'North', 'East'] as const

export type Target = 100 | 50

export type PassDirection = 'left' | 'right' | 'across' | 'none'

/** Hand 1 passes left, hand 2 right, hand 3 across, hand 4 keeps; repeat. */
const PASS_CYCLE: readonly PassDirection[] = ['left', 'right', 'across', 'none']

/** How many seats clockwise the cards travel. */
const PASS_OFFSET: Record<PassDirection, number> = {
  left: 1,
  right: 3,
  across: 2,
  none: 0,
}

export const QUEEN_OF_SPADES: Card = 'QS'
export const TWO_OF_CLUBS: Card = '2C'
export const TRICKS_PER_HAND = 13

/**
 * - `passing`: everyone chooses three cards (never in hand 4 of the cycle).
 * - `playing`: `turn` is to play a card to the trick.
 * - `trick-complete`: four cards are down and the trick is still on the table,
 *   so people can see who took it; `collectTrick` clears it.
 * - `hand-over`: the hand has been scored; `nextHand` deals the next one.
 * - `game-over`: someone reached the target when the last hand was scored.
 */
export type Phase =
  'passing' | 'playing' | 'trick-complete' | 'hand-over' | 'game-over'

export interface Play {
  seat: Seat
  card: Card
}

export interface FinishedTrick {
  plays: readonly Play[]
  winner: Seat
  points: number
}

export interface Game {
  target: Target
  /** Counted from 1. Settles the passing direction. */
  handNumber: number
  /** Running totals, carried from hand to hand. Lower is better. */
  totals: readonly number[]
  /** Each seat's cards, always sorted by suit and then rank. */
  hands: readonly (readonly Card[])[]
  phase: Phase
  /** The three cards each seat passed this hand, once passing is done. */
  passed: readonly (readonly Card[])[] | null
  /** The cards on the table, in the order they were played. */
  trick: readonly Play[]
  /** Tricks already collected this hand, 0 to 13. */
  trickNumber: number
  /** Who plays next, or who will lead once the finished trick is collected. */
  turn: Seat
  heartsBroken: boolean
  /** The cards each seat has taken in tricks this hand. */
  taken: readonly (readonly Card[])[]
  /** Every card played this hand, in order: the memory any player at the
   *  table could have, since every card is played face up. */
  played: readonly Play[]
  lastTrick: FinishedTrick | null
  /** This hand's score per seat, once it has been scored. */
  handScores: readonly number[] | null
  /** The seat that shot the moon in the hand just scored, if any. */
  moon: Seat | null
}

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat
}

export function passDirection(handNumber: number): PassDirection {
  return PASS_CYCLE[(handNumber - 1) % PASS_CYCLE.length]
}

/** The seat `from` passes to this hand; itself in a hand with no passing. */
export function passTarget(from: Seat, direction: PassDirection): Seat {
  return ((from + PASS_OFFSET[direction]) % 4) as Seat
}

/** The seat whose three cards `to` receives. */
export function passSource(to: Seat, direction: PassDirection): Seat {
  return ((to + 4 - PASS_OFFSET[direction]) % 4) as Seat
}

export function pointsOf(card: Card): number {
  if (card === QUEEN_OF_SPADES) return 13
  return suitOf(card) === 'H' ? 1 : 0
}

export function pointsIn(cards: readonly Card[]): number {
  return cards.reduce((sum, card) => sum + pointsOf(card), 0)
}

/** Deals the whole deck, thirteen sorted cards to each seat. */
export function deal(rng: Rng): Card[][] {
  const deck = shuffle(rng)
  return SEATS.map((seat) => sortHand(deck.slice(seat * 13, seat * 13 + 13)))
}

function holderOfTwo(hands: readonly (readonly Card[])[]): Seat {
  return SEATS.find((seat) => hands[seat].includes(TWO_OF_CLUBS)) ?? YOU
}

/**
 * A freshly dealt hand. With no passing this hand, play starts at once with
 * the holder of the 2♣.
 */
export function startHand(options: {
  hands: readonly (readonly Card[])[]
  handNumber?: number
  totals?: readonly number[]
  target?: Target
}): Game {
  const { hands, handNumber = 1, totals = [0, 0, 0, 0], target = 100 } = options
  const all = hands.flat()
  if (
    hands.length !== 4 ||
    hands.some((hand) => hand.length !== 13) ||
    new Set(all).size !== DECK.length
  ) {
    throw new Error('A deal is 52 different cards, 13 to each seat')
  }
  const sorted = hands.map(sortHand)
  const passing = passDirection(handNumber) !== 'none'
  return {
    target,
    handNumber,
    totals: [...totals],
    hands: sorted,
    phase: passing ? 'passing' : 'playing',
    passed: null,
    trick: [],
    trickNumber: 0,
    turn: holderOfTwo(sorted),
    heartsBroken: false,
    taken: [[], [], [], []],
    played: [],
    lastTrick: null,
    handScores: null,
    moon: null,
  }
}

export function newGame(target: Target, rng: Rng): Game {
  return startHand({ hands: deal(rng), target })
}

/** Deals the hand after a scored one, carrying the totals over. */
export function nextHand(game: Game, rng: Rng): Game {
  if (game.phase !== 'hand-over') return game
  return startHand({
    hands: deal(rng),
    handNumber: game.handNumber + 1,
    totals: game.totals,
    target: game.target,
  })
}

/**
 * Everyone's three cards change hands at once, so what you are given cannot
 * affect what you pass. `choices` is indexed by seat. Anything other than
 * three of the seat's own cards leaves the game unchanged.
 */
export function passCards(
  game: Game,
  choices: readonly (readonly Card[])[],
): Game {
  if (game.phase !== 'passing' || choices.length !== 4) return game
  const valid = SEATS.every((seat) => {
    const chosen = choices[seat]
    return (
      chosen.length === 3 &&
      new Set(chosen).size === 3 &&
      chosen.every((card) => game.hands[seat].includes(card))
    )
  })
  if (!valid) return game

  const direction = passDirection(game.handNumber)
  const hands = SEATS.map((seat) => {
    const kept = game.hands[seat].filter((c) => !choices[seat].includes(c))
    return sortHand([...kept, ...choices[passSource(seat, direction)]])
  })
  return {
    ...game,
    hands,
    phase: 'playing',
    passed: choices.map(sortHand),
    turn: holderOfTwo(hands),
  }
}

/** The three cards `seat` was given this hand, and who gave them. */
export function receivedBy(
  game: Game,
  seat: Seat,
): { from: Seat; cards: readonly Card[] } | null {
  if (!game.passed) return null
  const from = passSource(seat, passDirection(game.handNumber))
  return { from, cards: game.passed[from] }
}

/** What deciding a legal card needs: enough for a computer seat's view. */
export interface TrickContext {
  hand: readonly Card[]
  trick: readonly Play[]
  firstTrick: boolean
  heartsBroken: boolean
}

/** The cards `hand` may play to `trick` under every rule of the game. */
export function legalFrom(context: TrickContext): Card[] {
  const { hand, trick, firstTrick, heartsBroken } = context
  if (trick.length === 0) {
    if (firstTrick) return hand.filter((card) => card === TWO_OF_CLUBS)
    if (!heartsBroken) {
      // A hand of nothing but hearts may lead one, which breaks them.
      const others = hand.filter((card) => suitOf(card) !== 'H')
      if (others.length > 0) return others
    }
    return [...hand]
  }
  const led = suitOf(trick[0].card)
  const following = hand.filter((card) => suitOf(card) === led)
  if (following.length > 0) return following
  if (firstTrick) {
    // No points on the first trick -- unless points are all there is.
    const blank = hand.filter((card) => pointsOf(card) === 0)
    if (blank.length > 0) return blank
  }
  return [...hand]
}

export function contextFor(game: Game, seat: Seat): TrickContext {
  return {
    hand: game.hands[seat],
    trick: game.trick,
    firstTrick: game.trickNumber === 0,
    heartsBroken: game.heartsBroken,
  }
}

/** The cards the seat to move may play; empty when nobody may play. */
export function legalCards(game: Game): Card[] {
  if (game.phase !== 'playing') return []
  return legalFrom(contextFor(game, game.turn))
}

/**
 * Why the seat to move may not play `card`, in words for the status line, or
 * `null` when it may.
 */
export function refusal(game: Game, card: Card): string | null {
  if (game.phase !== 'playing') return null
  if (legalCards(game).includes(card)) return null
  const hand = game.hands[game.turn]
  if (!hand.includes(card)) return 'That card is not in your hand.'
  if (game.trick.length === 0) {
    if (game.trickNumber === 0) return 'The 2♣ must lead the first trick.'
    return 'Hearts are not broken yet, so you cannot lead one while you hold another suit.'
  }
  const led = suitOf(game.trick[0].card)
  if (hand.some((c) => suitOf(c) === led)) {
    return `You must follow ${SUIT_NAMES[led]} while you hold any.`
  }
  return `No hearts and no Queen of Spades on the first trick while you hold another card.`
}

/** The play that is winning `trick`: the highest card of the suit led. */
export function winningPlay(trick: readonly Play[]): Play {
  const led = suitOf(trick[0].card)
  let best = trick[0]
  for (const play of trick) {
    if (suitOf(play.card) === led && rankOf(play.card) > rankOf(best.card)) {
      best = play
    }
  }
  return best
}

/**
 * The seat to move plays `card`. An illegal card leaves the game unchanged,
 * which is how a caller can tell. The fourth card completes the trick, which
 * stays on the table until `collectTrick`.
 */
export function playCard(game: Game, card: Card): Game {
  if (!legalCards(game).includes(card)) return game
  const seat = game.turn
  const hands = game.hands.map((hand, s) =>
    s === seat ? hand.filter((c) => c !== card) : hand,
  )
  const play: Play = { seat, card }
  const trick = [...game.trick, play]
  const next: Game = {
    ...game,
    hands,
    trick,
    played: [...game.played, play],
    heartsBroken: game.heartsBroken || suitOf(card) === 'H',
  }
  if (trick.length < 4) return { ...next, turn: nextSeat(seat) }

  const winner = winningPlay(trick).seat
  const cards = trick.map((p) => p.card)
  return {
    ...next,
    phase: 'trick-complete',
    turn: winner,
    taken: game.taken.map((t, s) => (s === winner ? [...t, ...cards] : t)),
    lastTrick: { plays: trick, winner, points: pointsIn(cards) },
  }
}

/**
 * Clears a finished trick; its winner leads the next. After the thirteenth the
 * hand is scored, and the game ends if anyone has reached the target.
 */
export function collectTrick(game: Game): Game {
  if (game.phase !== 'trick-complete') return game
  const trickNumber = game.trickNumber + 1
  const cleared: Game = { ...game, trick: [], trickNumber, phase: 'playing' }
  return trickNumber === TRICKS_PER_HAND ? scoreHand(cleared) : cleared
}

/**
 * One hand's scores from the cards each seat took: a point per heart and
 * thirteen for the Queen of Spades. A seat that took all 26 shot the moon and
 * scores 0, and everyone else 26.
 */
export function handScores(taken: readonly (readonly Card[])[]): {
  scores: number[]
  moon: Seat | null
} {
  const raw = taken.map(pointsIn)
  const shooter = SEATS.find((seat) => raw[seat] === 26) ?? null
  if (shooter === null) return { scores: raw, moon: null }
  return {
    scores: SEATS.map((seat) => (seat === shooter ? 0 : 26)),
    moon: shooter,
  }
}

function scoreHand(game: Game): Game {
  const { scores, moon } = handScores(game.taken)
  const totals = game.totals.map((total, seat) => total + scores[seat])
  const over = totals.some((total) => total >= game.target)
  return {
    ...game,
    totals,
    handScores: scores,
    moon,
    phase: over ? 'game-over' : 'hand-over',
  }
}

/** The seats sharing the lowest total; empty until the game is over. */
export function winners(game: Game): Seat[] {
  if (game.phase !== 'game-over') return []
  const low = Math.min(...game.totals)
  return SEATS.filter((seat) => game.totals[seat] === low)
}

/** Points each seat has taken so far this hand, before any moon. */
export function pointsTaken(game: Game): number[] {
  return game.taken.map(pointsIn)
}

export function listCards(cards: readonly Card[]): string {
  return cards.map(shortName).join(', ')
}
