import { cardCode, packs, parseCard, type Card } from './cards'
import {
  ACTIONS,
  deal,
  newGame,
  playOutDealer,
  type Action,
  type Decks,
  type Game,
  type Tally,
} from './game'
import { seededRng, shuffle } from '../shared/random'

/**
 * Rigged tables for the tests, in the style of the doc's test cases: name the
 * cards on top of the shoe in dealing order -- player, dealer upcard, player,
 * dealer hole card, then whatever is drawn next -- and every case has a known
 * deck order.
 */

export interface Rig {
  decks?: Decks
  /** The session tally so far; empty by default. */
  tally?: Tally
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
  const rng = seededRng(rig.seed ?? 1)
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
  const fresh = newGame(decks, rng)
  let game: Game = {
    ...fresh,
    tally: rig.tally ?? fresh.tally,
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
  return playOutDealer(rigged(rig), seededRng(rig.seed ?? 1))
}

/** Cards as codes, for compact assertions: `['KS', '7D']`. */
export function codes(cards: readonly Card[]): string[] {
  return cards.map(cardCode)
}
