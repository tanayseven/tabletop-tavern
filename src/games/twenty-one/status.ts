import { ACE, cardValue, totalText } from './cards'
import {
  activeHand,
  dealerHasNatural,
  isNatural,
  legalActions,
  roundTally,
  shoeSize,
  type Game,
  type Hand,
  type Note,
  type Result,
  type Tally,
} from './game'

/**
 * Everything the player reads: the status line, the notes under it, each
 * hand's total and result, and the tally. Kept out of the component so the
 * wording the doc spells out is tested without rendering anything.
 */

/** `Natural 21`, `Soft 17`, `16` or `Bust (24)`. */
export function handTotalText(hand: Hand): string {
  return isNatural(hand) ? 'Natural 21' : totalText(hand.cards)
}

const RESULT_WORDS: Record<Result, string> = {
  win: 'Win',
  lose: 'Lose',
  push: 'Tie',
  bust: 'Bust',
}

/** `Win`, `Lose`, `Tie` or `Bust`; nothing while the hand is undecided. */
export function resultText(hand: Hand): string {
  return hand.result === null ? '' : RESULT_WORDS[hand.result]
}

/** `Won 3 · Lost 2 · Tied 1`. */
export function tallyText(tally: Tally): string {
  return `Won ${tally.won} · Lost ${tally.lost} · Tied ${tally.tied}`
}

/** What a screen reader hears for the tally line. */
export function tallyLabel(tally: Tally): string {
  return `Hands won ${tally.won}, lost ${tally.lost}, tied ${tally.tied}`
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
  return dealerHasNatural(game) ? 'Natural 21' : totalText(game.dealer)
}

/** `Hand 2 of 3` once there has been a split, otherwise `Your hand`. */
export function handName(game: Game, index: number): string {
  return game.hands.length > 1
    ? `Hand ${index + 1} of ${game.hands.length}`
    : 'Your hand'
}

/** `Hit, stand or split?` -- only the choices actually open. */
function choicesText(game: Game): string {
  return legalActions(game).split ? 'Hit, stand or split?' : 'Hit or stand?'
}

/** `You won this hand.` for one hand; `This round: 1 won, 1 lost.` for more. */
function roundText(game: Game): string {
  const round = roundTally(game)
  if (game.hands.length === 1) {
    if (round.won) return 'You won this hand.'
    if (round.lost) return 'You lost this hand.'
    return 'You tied this hand.'
  }
  const parts: string[] = []
  if (round.won) parts.push(`${round.won} won`)
  if (round.lost) parts.push(`${round.lost} lost`)
  if (round.tied) parts.push(`${round.tied} tied`)
  return `This round: ${parts.join(', ')}.`
}

export function statusText(game: Game): string {
  if (game.phase === 'dealer') return 'Dealer plays…'
  const hand = activeHand(game)
  if (hand) {
    return (
      `${handName(game, game.active)}: ${handTotalText(hand)}. ` +
      `Dealer shows ${upcardText(game)}. ${choicesText(game)}`
    )
  }
  if (game.hands.length === 0) return 'Press Deal to start.'
  return `${roundText(game)} Press Deal to play again.`
}

const NOTE_TEXT: Record<Note, string> = {
  // Kept short: two notes can arrive in one round (a reshuffle and the
  // dealer's check), and together they must fit the two lines reserved for
  // them at the 400px minimum, or the cards would move down.
  reshuffled: 'The whole shoe was reshuffled before this hand.',
  'shoe-refilled': 'The shoe ran out; the discards were shuffled in.',
  'fresh-pack': 'The shoe and discards ran out; a fresh pack was opened.',
  'dealer-checked': 'The dealer checked for a natural and has none.',
  'dealer-natural': 'The dealer checked the face-down card: a natural.',
}

export function notesText(game: Game): string {
  return game.notes.map((note) => NOTE_TEXT[note]).join(' ')
}

export function shoeText(game: Game): string {
  return `Cards left in the shoe: ${game.shoe.length} of ${shoeSize(game)}`
}
