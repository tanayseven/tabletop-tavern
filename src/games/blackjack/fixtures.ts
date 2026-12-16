import type { Rng } from '../shared/difficulty'
import { cardCode, packs, parseCard, shuffle, type Card } from './cards'
import {
  ACTIONS,
  deal,
  maxBet,
  newGame,
  playOutDealer,
  type Action,
  type Decks,
  type Game,
} from './game'

/**
 * Rigged tables for the tests, in the style of the doc's test cases: name the
 * cards on top of the shoe in dealing order -- player, dealer upcard, player,
 * dealer hole card, then whatever is drawn next -- and every case has a known
 * deck order.
 */

/** A small seeded generator (mulberry32), so shuffles repeat between runs. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Rig {
  decks?: Decks
  chips?: number
  bet?: number
  /** Cards on top of an otherwise shuffled shoe, top first. */
  top?: string[]
  /** The whole shoe, top first; every other card starts in the discards. */
  stack?: string[]
  /** Deal straight away. */
  deal?: boolean
  /** Then take these actions in turn (implies `deal`). */
  actions?: Action[]
  seed?: number
}

function takeOut(cards: string[], code: string) {
  const index = cards.indexOf(code)
  if (index < 0) throw new Error(`no ${code} left to rig`)
  cards.splice(index, 1)
}

/** The game the rig describes, dealt and played as far as it says. */
export function rigged(rig: Rig): Game {
  const decks = rig.decks ?? 6
  const rng = seeded(rig.seed ?? 1)
  const rest = shuffle(packs(decks), rng).map(cardCode)
  let shoe: string[]
  let discards: string[] = []
  if (rig.stack) {
    for (const code of rig.stack) takeOut(rest, code)
    shoe = rig.stack
    discards = rest
  } else {
    for (const code of rig.top ?? []) takeOut(rest, code)
    shoe = [...(rig.top ?? []), ...rest]
  }
  const chips = rig.chips ?? newGame(decks, rng).chips
  let game: Game = {
    ...newGame(decks, rng),
    chips,
    bet: Math.min(rig.bet ?? 10, maxBet(chips)),
    shoe: shoe.map(parseCard),
    discards: discards.map(parseCard),
  }
  if (rig.deal || rig.actions) game = deal(game, rng)
  for (const action of rig.actions ?? []) {
    const next = ACTIONS[action](game, rng)
    if (next === game) throw new Error(`illegal rigged action: ${action}`)
    game = next
  }
  return game
}

/** The rig, then the dealer's turn played out, as the component would. */
export function riggedAndSettled(rig: Rig): Game {
  return playOutDealer(rigged(rig), seeded(rig.seed ?? 1))
}

/** Cards as codes, for compact assertions: `['KS', '7D']`. */
export function codes(cards: readonly Card[]): string[] {
  return cards.map(cardCode)
}
