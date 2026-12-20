import type { Rng } from '../shared/difficulty'
import {
  ACE,
  handTotal,
  isTenValue,
  isTwoCardTwentyOne,
  packs,
  type Card,
} from './cards'
import { shuffle } from '../shared/random'

/**
 * The rules of Twenty-One as docs/twenty-one.html sets them out: one player
 * against a dealer who stands on all 17s, with a shoe of one, two or six decks.
 *
 * Nothing is ever wagered. Each hand simply wins, loses or ties, and the
 * session keeps a tally of how many did which -- there are no chips, stakes or
 * payouts, so that the app stays suitable for younger players.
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

/** Most hands a round can be split into. */
export const MAX_HANDS = 4

/**
 * - `ready`: between rounds; the last round's hands stay in view until Deal.
 * - `player`: the player is acting on `hands[active]`.
 * - `dealer`: every player hand is finished and the dealer plays out.
 */
export type Phase = 'ready' | 'player' | 'dealer'

/** A bust is a loss decided before the dealer has played. */
export type Result = 'win' | 'lose' | 'push' | 'bust'

/** Things the player is told about, beyond the cards themselves. */
export type Note =
  | 'reshuffled'
  | 'shoe-refilled'
  | 'fresh-pack'
  | 'dealer-checked'
  | 'dealer-natural'

export interface Hand {
  readonly cards: readonly Card[]
  /** Its turn is over: stood, bust, reached 21 or split aces. */
  readonly done: boolean
  /** A two-card 21 on a split hand is an ordinary 21, not a natural. */
  readonly fromSplit: boolean
  /** Split aces take one card each and may not act again. */
  readonly splitAces: boolean
  /** Set when the hand is settled -- or the moment it busts. */
  readonly result: Result | null
}

/** Hands won, lost and tied this session. Each split hand counts. */
export interface Tally {
  readonly won: number
  readonly lost: number
  readonly tied: number
}

export const EMPTY_TALLY: Tally = { won: 0, lost: 0, tied: 0 }

export interface Game {
  readonly decks: Decks
  readonly phase: Phase
  readonly tally: Tally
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

/** A fresh session: an empty tally and a freshly shuffled shoe. */
export function newGame(decks: Decks, rng: Rng): Game {
  return {
    decks,
    phase: 'ready',
    tally: EMPTY_TALLY,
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

export function canDeal(game: Game): boolean {
  return game.phase === 'ready'
}

/** A natural: an ace and a ten-value card as an unsplit hand's first two. */
export function isNatural(hand: Hand): boolean {
  return !hand.fromSplit && isTwoCardTwentyOne(hand.cards)
}

export function dealerHasNatural(game: Game): boolean {
  return isTwoCardTwentyOne(game.dealer)
}

export function activeHand(game: Game): Hand | null {
  return game.phase === 'player' ? (game.hands[game.active] ?? null) : null
}

export interface Actions {
  hit: boolean
  stand: boolean
  split: boolean
}

const NO_ACTIONS: Actions = { hit: false, stand: false, split: false }

/** What the player may do with the hand in play. */
export function legalActions(game: Game): Actions {
  const hand = activeHand(game)
  if (!hand || hand.done) return NO_ACTIONS
  return {
    hit: true,
    stand: true,
    // Same rank, not just the same value: a King and a Queen cannot be split.
    split:
      hand.cards.length === 2 &&
      hand.cards[0].rank === hand.cards[1].rank &&
      game.hands.length < MAX_HANDS,
  }
}

/** The tally with each settled hand counted once; a bust is a loss. */
export function addToTally(tally: Tally, hands: readonly Hand[]): Tally {
  let { won, lost, tied } = tally
  for (const hand of hands) {
    if (hand.result === 'win') won += 1
    else if (hand.result === 'push') tied += 1
    else if (hand.result !== null) lost += 1
  }
  return { won, lost, tied }
}

/** How the hands in view came out: the round just played, once settled. */
export function roundTally(game: Game): Tally {
  return addToTally(EMPTY_TALLY, game.hands)
}

// --- The working copy -------------------------------------------------------
//
// An action may draw several cards, reshuffle the shoe and settle the round, so
// each one copies the game once, works on the copy, and hands it back. Nothing
// outside this module ever sees a draft.

interface DraftHand {
  cards: Card[]
  done: boolean
  fromSplit: boolean
  splitAces: boolean
  result: Result | null
}

interface Draft {
  decks: Decks
  phase: Phase
  tally: Tally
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

function newHand(): DraftHand {
  return {
    cards: [],
    done: false,
    fromSplit: false,
    splitAces: false,
    result: null,
  }
}

/**
 * The top card of the shoe. A shoe that runs dry mid-hand is refilled from the
 * discards -- never from cards in play -- and if even those are gone, a fresh
 * pack is opened.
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

/** Decides every hand against the dealer's final total and counts it. */
function settle(d: Draft) {
  const dealer = handTotal(d.dealer).total
  const dealerNatural = isTwoCardTwentyOne(d.dealer)
  for (const hand of d.hands) {
    if (hand.result === 'bust') continue
    const { total } = handTotal(hand.cards)
    const natural = !hand.fromSplit && isTwoCardTwentyOne(hand.cards)
    if (natural) {
      hand.result = dealerNatural ? 'push' : 'win'
    } else if (dealerNatural) {
      hand.result = 'lose'
    } else if (dealer > 21 || total > dealer) {
      hand.result = 'win'
    } else if (total === dealer) {
      hand.result = 'push'
    } else {
      hand.result = 'lose'
    }
  }
  d.tally = addToTally(d.tally, d.hands)
  d.holeHidden = false
  d.active = -1
  d.phase = 'ready'
}

// --- Actions ------------------------------------------------------------------

/**
 * Deals: player, dealer upcard, player, dealer hole card. The round can end
 * right here, on a natural either side.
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

  const hand = newHand()
  d.hands = [hand]
  hand.cards.push(draw(d, rng))
  d.dealer.push(draw(d, rng))
  hand.cards.push(draw(d, rng))
  d.dealer.push(draw(d, rng))
  d.holeHidden = true
  d.phase = 'player'
  d.active = 0

  // The dealer's check, so the player never plays out a hand already lost.
  const up = d.dealer[0]
  if (up.rank === ACE || isTenValue(up)) {
    if (isTwoCardTwentyOne(d.dealer)) {
      d.notes.push('dealer-natural')
      hand.done = true
      settle(d)
      return d
    }
    d.notes.push('dealer-checked')
  }

  // A player natural wins at once; the dealer turns over and draws nothing.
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

/**
 * Splits a pair into two hands. The left hand gets its second card now and is
 * played first; the right one waits for its turn. Split aces get one card each
 * and stand.
 */
export function split(game: Game, rng: Rng): Game {
  if (!legalActions(game).split) return game
  const d = draft(game)
  const hand = d.hands[d.active]
  const right = newHand()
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

export type Action = 'hit' | 'stand' | 'split'

export const ACTIONS: Record<Action, (game: Game, rng: Rng) => Game> = {
  hit,
  stand,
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
