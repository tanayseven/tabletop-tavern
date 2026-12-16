import type { Rng } from '../shared/difficulty'
import {
  ACE,
  handTotal,
  isTenValue,
  isTwoCardTwentyOne,
  packs,
  shuffle,
  type Card,
} from './cards'

/**
 * The rules of Blackjack as docs/blackjack.html sets them out: one player
 * against a dealer who stands on all 17s, with a shoe of one, two or six decks.
 *
 * Every function takes a `Game` and returns a new one; nothing here mutates
 * its input. Anything that can reach the shoe takes an `Rng`, because the shoe
 * may need reshuffling part-way through an action.
 *
 * The dealer is not an opponent with choices -- it draws to 16 and stands on
 * 17 -- so there is no `ai.ts`: its turn is `dealerStep`, a rule like any other.
 */

export type Decks = 1 | 2 | 6

export const DECK_OPTIONS: readonly Decks[] = [1, 2, 6]
export const DEFAULT_DECKS: Decks = 6

export const START_CHIPS = 1000
export const MIN_BET = 10
export const MAX_BET = 500
/** Bets move in tens, so a 3 to 2 payout is always a whole number of chips. */
export const BET_STEP = 10
/** The chip buttons, smallest first. */
export const CHIP_STEPS = [10, 50, 100] as const
/** Most hands a round can be split into. */
export const MAX_HANDS = 4

/**
 * - `betting`: between hands; the last round's hands stay on the table.
 * - `player`: the player is acting on `hands[active]`.
 * - `dealer`: every player hand is finished and the dealer plays out.
 * - `over`: the session has ended; see `ending`.
 */
export type Phase = 'betting' | 'player' | 'dealer' | 'over'

/** Out of chips, or the player left the table. */
export type Ending = 'broke' | 'left'

export type Result = 'win' | 'lose' | 'push' | 'bust' | 'blackjack'

/** Things the player is told about, beyond the cards themselves. */
export type Note =
  | 'reshuffled'
  | 'shoe-refilled'
  | 'fresh-pack'
  | 'dealer-checked'
  | 'dealer-blackjack'

export interface Hand {
  readonly cards: readonly Card[]
  /** The chips riding on this hand: doubled by a double down. */
  readonly bet: number
  readonly doubled: boolean
  /** Its turn is over: stood, doubled, bust, reached 21 or split aces. */
  readonly done: boolean
  /** A two-card 21 on a split hand is an ordinary 21, not a blackjack. */
  readonly fromSplit: boolean
  /** Split aces take one card each and may not act again. */
  readonly splitAces: boolean
  /** Set when the hand is settled -- or the moment it busts. */
  readonly result: Result | null
  /** Chips won (positive) or lost (negative) once settled. */
  readonly net: number
}

export interface Game {
  readonly decks: Decks
  /** Chips in front of the player, not counting any that are bet. */
  readonly chips: number
  /**
   * The bet being set while betting, and the opening bet of the round in
   * play. It is offered again for the next hand.
   */
  readonly bet: number
  readonly phase: Phase
  readonly ending: Ending | null
  readonly dealer: readonly Card[]
  /** The dealer's second card is still face down. */
  readonly holeHidden: boolean
  /** Left to right. Empty only before the first hand of a session. */
  readonly hands: readonly Hand[]
  /** Index into `hands` while the player acts, otherwise -1. */
  readonly active: number
  /** Top of the shoe first. */
  readonly shoe: readonly Card[]
  /** Cards from finished hands, waiting to be shuffled back in. */
  readonly discards: readonly Card[]
  /** What happened this round that the cards alone don't say. */
  readonly notes: readonly Note[]
}

/** A fresh session: 1,000 chips, a 10-chip bet and a freshly shuffled shoe. */
export function newGame(decks: Decks, rng: Rng): Game {
  return {
    decks,
    chips: START_CHIPS,
    bet: MIN_BET,
    phase: 'betting',
    ending: null,
    dealer: [],
    holeHidden: false,
    hands: [],
    active: -1,
    shoe: shuffle(packs(decks), rng),
    discards: [],
    notes: [],
  }
}

export function shoeSize(game: Game): number {
  return game.decks * 52
}

/** The most the player may bet: the table limit, or every whole ten they hold. */
export function maxBet(chips: number): number {
  return Math.min(MAX_BET, Math.floor(chips / BET_STEP) * BET_STEP)
}

export function canAddChips(game: Game, amount: number): boolean {
  return game.phase === 'betting' && game.bet + amount <= maxBet(game.chips)
}

export function addChips(game: Game, amount: number): Game {
  if (!canAddChips(game, amount)) return game
  return { ...game, bet: game.bet + amount }
}

export function clearBet(game: Game): Game {
  if (game.phase !== 'betting' || game.bet === 0) return game
  return { ...game, bet: 0 }
}

export function canDeal(game: Game): boolean {
  return (
    game.phase === 'betting' &&
    game.bet >= MIN_BET &&
    game.bet <= maxBet(game.chips)
  )
}

/** "Leave Table" is offered between hands only, never mid-hand. */
export function canLeave(game: Game): boolean {
  return game.phase === 'betting'
}

export function leave(game: Game): Game {
  if (!canLeave(game)) return game
  return { ...game, phase: 'over', ending: 'left', active: -1 }
}

/** A blackjack: an ace and a ten-value card as an unsplit hand's first two. */
export function isBlackjack(hand: Hand): boolean {
  return !hand.fromSplit && isTwoCardTwentyOne(hand.cards)
}

export function dealerHasBlackjack(game: Game): boolean {
  return isTwoCardTwentyOne(game.dealer)
}

export function activeHand(game: Game): Hand | null {
  return game.phase === 'player' ? (game.hands[game.active] ?? null) : null
}

export interface Actions {
  hit: boolean
  stand: boolean
  double: boolean
  split: boolean
}

const NO_ACTIONS: Actions = {
  hit: false,
  stand: false,
  double: false,
  split: false,
}

/** What the player may do with the hand in play. */
export function legalActions(game: Game): Actions {
  const hand = activeHand(game)
  if (!hand || hand.done) return NO_ACTIONS
  const firstTwo = hand.cards.length === 2
  const affordable = game.chips >= hand.bet
  return {
    hit: true,
    stand: true,
    double: firstTwo && affordable,
    // Same rank, not just the same value: a King and a Queen cannot be split.
    split:
      firstTwo &&
      affordable &&
      hand.cards[0].rank === hand.cards[1].rank &&
      game.hands.length < MAX_HANDS,
  }
}

// --- The working copy -------------------------------------------------------
//
// An action may draw several cards, reshuffle the shoe and settle the round, so
// each one copies the game once, works on the copy, and hands it back. Nothing
// outside this module ever sees a draft.

interface DraftHand {
  cards: Card[]
  bet: number
  doubled: boolean
  done: boolean
  fromSplit: boolean
  splitAces: boolean
  result: Result | null
  net: number
}

interface Draft {
  decks: Decks
  chips: number
  bet: number
  phase: Phase
  ending: Ending | null
  dealer: Card[]
  holeHidden: boolean
  hands: DraftHand[]
  active: number
  shoe: Card[]
  discards: Card[]
  notes: Note[]
}

function draft(game: Game): Draft {
  return {
    ...game,
    dealer: [...game.dealer],
    hands: game.hands.map((hand) => ({ ...hand, cards: [...hand.cards] })),
    shoe: [...game.shoe],
    discards: [...game.discards],
    notes: [...game.notes],
  }
}

function newHand(bet: number): DraftHand {
  return {
    cards: [],
    bet,
    doubled: false,
    done: false,
    fromSplit: false,
    splitAces: false,
    result: null,
    net: 0,
  }
}

/**
 * The top card of the shoe. A shoe that runs dry mid-hand is refilled from the
 * discards -- never from cards on the table -- and if even those are gone, a
 * fresh pack is opened.
 */
function draw(d: Draft, rng: Rng): Card {
  if (d.shoe.length === 0) {
    if (d.discards.length > 0) {
      d.shoe = shuffle(d.discards, rng)
      d.discards = []
      d.notes.push('shoe-refilled')
    } else {
      d.shoe = shuffle(packs(1), rng)
      d.notes.push('fresh-pack')
    }
  }
  return d.shoe.shift() as Card
}

/** Bust loses at once; exactly 21 stands, because hitting it gains nothing. */
function finishIfDone(hand: DraftHand) {
  const { total } = handTotal(hand.cards)
  if (total > 21) {
    hand.done = true
    hand.result = 'bust'
    hand.net = -hand.bet
  } else if (total === 21) {
    hand.done = true
  }
}

/**
 * Moves play on to the first unfinished hand, giving a split hand its second
 * card only when its turn comes. With none left, the dealer's turn begins.
 */
function advance(d: Draft, rng: Rng) {
  for (;;) {
    const index = d.hands.findIndex((hand) => !hand.done)
    if (index < 0) {
      d.phase = 'dealer'
      d.active = -1
      return
    }
    d.active = index
    const hand = d.hands[index]
    if (hand.cards.length === 1) {
      hand.cards.push(draw(d, rng))
      finishIfDone(hand)
      if (hand.done) continue
    }
    return
  }
}

/** Pays out every hand against the dealer's final total, then ends the round. */
function settle(d: Draft) {
  const dealer = handTotal(d.dealer).total
  const dealerNatural = isTwoCardTwentyOne(d.dealer)
  for (const hand of d.hands) {
    if (hand.result === 'bust') continue
    const { total } = handTotal(hand.cards)
    const natural = !hand.fromSplit && isTwoCardTwentyOne(hand.cards)
    let back = 0
    if (natural) {
      hand.result = dealerNatural ? 'push' : 'blackjack'
      back = dealerNatural ? hand.bet : hand.bet + (hand.bet * 3) / 2
    } else if (dealerNatural) {
      hand.result = 'lose'
    } else if (dealer > 21 || total > dealer) {
      hand.result = 'win'
      back = hand.bet * 2
    } else if (total === dealer) {
      hand.result = 'push'
      back = hand.bet
    } else {
      hand.result = 'lose'
    }
    d.chips += back
    hand.net = back - hand.bet
  }
  d.holeHidden = false
  d.active = -1
  d.phase = 'betting'
  // The same bet again, cut to what the player can still afford.
  d.bet = Math.min(d.bet, maxBet(d.chips))
  if (d.chips < MIN_BET) {
    d.phase = 'over'
    d.ending = 'broke'
  }
}

// --- Actions ------------------------------------------------------------------

/**
 * Takes the bet and deals: player, dealer upcard, player, dealer hole card.
 * The round can end right here, on a dealer blackjack or a player blackjack.
 */
export function deal(game: Game, rng: Rng): Game {
  if (!canDeal(game)) return game
  const d = draft(game)
  d.notes = []

  // Last round's cards go to the discards...
  for (const hand of d.hands) d.discards.push(...hand.cards)
  d.discards.push(...d.dealer)
  d.hands = []
  d.dealer = []

  // ...and if three quarters of the shoe has been dealt, everything goes back.
  if (d.shoe.length < shoeSize(game) / 4) {
    d.shoe = shuffle([...d.shoe, ...d.discards], rng)
    d.discards = []
    d.notes.push('reshuffled')
  }

  d.chips -= d.bet
  const hand = newHand(d.bet)
  d.hands = [hand]
  hand.cards.push(draw(d, rng))
  d.dealer.push(draw(d, rng))
  hand.cards.push(draw(d, rng))
  d.dealer.push(draw(d, rng))
  d.holeHidden = true
  d.phase = 'player'
  d.active = 0

  // The dealer's check, before the player can put more chips at risk.
  const up = d.dealer[0]
  if (up.rank === ACE || isTenValue(up)) {
    if (isTwoCardTwentyOne(d.dealer)) {
      d.notes.push('dealer-blackjack')
      hand.done = true
      settle(d)
      return d
    }
    d.notes.push('dealer-checked')
  }

  // A player blackjack is paid at once; the dealer turns over and draws nothing.
  if (isTwoCardTwentyOne(hand.cards)) {
    hand.done = true
    settle(d)
  }
  return d
}

export function hit(game: Game, rng: Rng): Game {
  if (!legalActions(game).hit) return game
  const d = draft(game)
  const hand = d.hands[d.active]
  hand.cards.push(draw(d, rng))
  finishIfDone(hand)
  if (hand.done) advance(d, rng)
  return d
}

export function stand(game: Game, rng: Rng): Game {
  if (!legalActions(game).stand) return game
  const d = draft(game)
  d.hands[d.active].done = true
  advance(d, rng)
  return d
}

/** Doubles the bet for exactly one more card, then ends the hand's turn. */
export function double(game: Game, rng: Rng): Game {
  if (!legalActions(game).double) return game
  const d = draft(game)
  const hand = d.hands[d.active]
  d.chips -= hand.bet
  hand.bet *= 2
  hand.doubled = true
  hand.cards.push(draw(d, rng))
  finishIfDone(hand)
  hand.done = true
  advance(d, rng)
  return d
}

/**
 * Splits a pair into two hands with equal bets. The left hand gets its second
 * card now and is played first; the right one waits for its turn. Split aces
 * get one card each and stand.
 */
export function split(game: Game, rng: Rng): Game {
  if (!legalActions(game).split) return game
  const d = draft(game)
  const hand = d.hands[d.active]
  d.chips -= hand.bet
  const right = newHand(hand.bet)
  right.cards.push(hand.cards.pop() as Card)
  hand.fromSplit = true
  right.fromSplit = true
  d.hands.splice(d.active + 1, 0, right)

  if (hand.cards[0].rank === ACE) {
    for (const h of [hand, right]) {
      h.splitAces = true
      h.cards.push(draw(d, rng))
      finishIfDone(h)
      h.done = true
    }
    advance(d, rng)
    return d
  }

  hand.cards.push(draw(d, rng))
  finishIfDone(hand)
  if (hand.done) advance(d, rng)
  return d
}

export type Action = 'hit' | 'stand' | 'double' | 'split'

export const ACTIONS: Record<Action, (game: Game, rng: Rng) => Game> = {
  hit,
  stand,
  double,
  split,
}

/**
 * One visible step of the dealer's turn: turn the hole card over, draw a card,
 * or -- standing on 17 or more, or with every hand already bust -- settle.
 * Returns the game unchanged outside the dealer's turn.
 */
export function dealerStep(game: Game, rng: Rng): Game {
  if (game.phase !== 'dealer') return game
  const d = draft(game)
  if (d.holeHidden) {
    d.holeHidden = false
    return d
  }
  const live = d.hands.some((hand) => hand.result !== 'bust')
  // Stands on all 17s, soft ones included.
  if (live && handTotal(d.dealer).total < 17) {
    d.dealer.push(draw(d, rng))
    return d
  }
  settle(d)
  return d
}

/**
 * Plays the dealer's turn out at once -- for tests, which don't need the pause
 * between cards. The bound is generous: a dealer reaches 17 well inside it.
 */
export function playOutDealer(game: Game, rng: Rng): Game {
  let current = game
  for (let guard = 0; guard < 64 && current.phase === 'dealer'; guard++) {
    current = dealerStep(current, rng)
  }
  return current
}

/** The chips won or lost over the round on the table. */
export function roundNet(game: Game): number {
  return game.hands.reduce((sum, hand) => sum + hand.net, 0)
}

/** A new session with the same number of decks. */
export function restart(game: Game, rng: Rng): Game {
  return newGame(game.decks, rng)
}
