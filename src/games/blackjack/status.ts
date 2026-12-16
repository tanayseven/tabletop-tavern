import { ACE, cardValue, totalText } from './cards'
import {
  activeHand,
  dealerHasBlackjack,
  isBlackjack,
  legalActions,
  roundNet,
  shoeSize,
  START_CHIPS,
  type Game,
  type Hand,
  type Note,
  type Result,
} from './game'

/**
 * Everything the player reads: the status line, the notes under it and each
 * hand's total and result. Kept out of the component so the wording the doc
 * spells out is tested without rendering anything.
 */

/** `1,240` -- chip counts run into the thousands. */
export function chips(n: number): string {
  return n.toLocaleString('en-GB')
}

/** `+150`, `−100` (a true minus sign) or `0`. */
export function signed(n: number): string {
  if (n > 0) return `+${chips(n)}`
  if (n < 0) return `−${chips(-n)}`
  return '0'
}

/** `Blackjack`, `Soft 17`, `16` or `Bust (24)`. */
export function handTotalText(hand: Hand): string {
  return isBlackjack(hand) ? 'Blackjack' : totalText(hand.cards)
}

const RESULT_WORDS: Record<Result, string> = {
  win: 'Win',
  lose: 'Lose',
  push: 'Push',
  bust: 'Bust',
  blackjack: 'Blackjack',
}

/** `Win +100`, `Lose −100`, `Push`, `Blackjack +150`, `Bust −100`. */
export function resultText(hand: Hand): string {
  if (hand.result === null) return ''
  if (hand.result === 'push') return 'Push'
  return `${RESULT_WORDS[hand.result]} ${signed(hand.net)}`
}

/** What the dealer's upcard is worth, as the status line says it. */
function upcardText(game: Game): string {
  const up = game.dealer[0]
  return up.rank === ACE ? 'an ace' : String(cardValue(up))
}

/** `Showing 9` while the hole card is down, then the dealer's real total. */
export function dealerTotalText(game: Game): string {
  if (game.dealer.length === 0) return ''
  if (game.holeHidden) return `Showing ${upcardText(game)}`
  return dealerHasBlackjack(game) ? 'Blackjack' : totalText(game.dealer)
}

/** `Hand 2 of 3` once there has been a split, otherwise `Your hand`. */
export function handName(game: Game, index: number): string {
  return game.hands.length > 1
    ? `Hand ${index + 1} of ${game.hands.length}`
    : 'Your hand'
}

/** `Hit, stand or double?` -- only the choices actually open. */
function choicesText(game: Game): string {
  const legal = legalActions(game)
  const options = ['hit', 'stand']
  if (legal.double) options.push('double')
  if (legal.split) options.push('split')
  const last = options.pop()
  const text = `${options.join(', ')} or ${last}?`
  return text[0].toUpperCase() + text.slice(1)
}

export function statusText(game: Game): string {
  if (game.phase === 'over') {
    if (game.ending === 'broke') {
      return `Out of chips — the session is over with ${chips(game.chips)} chips left.`
    }
    const diff = game.chips - START_CHIPS
    const how =
      diff > 0
        ? `up ${chips(diff)}`
        : diff < 0
          ? `down ${chips(-diff)}`
          : 'even'
    return `You left the table with ${chips(game.chips)} chips — ${how} on the ${chips(START_CHIPS)} you started with.`
  }
  if (game.phase === 'dealer') return 'Dealer plays…'
  const hand = activeHand(game)
  if (hand) {
    return (
      `${handName(game, game.active)}: ${handTotalText(hand)}. ` +
      `Dealer shows ${upcardText(game)}. ${choicesText(game)}`
    )
  }
  if (game.hands.length === 0) return 'Place your bet, then press Deal.'
  const net = roundNet(game)
  const outcome =
    net > 0
      ? `You won ${chips(net)} chips`
      : net < 0
        ? `You lost ${chips(-net)} chips`
        : 'You came out even'
  return `${outcome} this hand. Place your next bet.`
}

const NOTE_TEXT: Record<Note, string> = {
  // Kept short: two notes can arrive in one round (a reshuffle and the
  // dealer's check), and together they must fit the two lines reserved for
  // them at the 400px minimum, or the table would move down.
  reshuffled: 'The whole shoe was reshuffled before this hand.',
  'shoe-refilled': 'The shoe ran out; the discards were shuffled in.',
  'fresh-pack': 'The shoe and discards ran out; a fresh pack was opened.',
  'dealer-checked': 'The dealer checked for blackjack and has none.',
  'dealer-blackjack': 'The dealer checked the face-down card: blackjack.',
}

export function notesText(game: Game): string {
  return game.notes.map((note) => NOTE_TEXT[note]).join(' ')
}

export function shoeText(game: Game): string {
  return `Cards left in the shoe: ${game.shoe.length} of ${shoeSize(game)}`
}
