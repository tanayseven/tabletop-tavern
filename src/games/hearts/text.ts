import { SUIT_NAMES, suitOf } from './cards'
import {
  listCards,
  passDirection,
  passTarget,
  receivedBy,
  SEAT_NAMES,
  winners,
  YOU,
  type Game,
  type PassDirection,
  type Seat,
} from './game'
import type { Stat } from '../shared/hud/stat'
import { plural } from '../shared/text'

/**
 * Every sentence the game shows, kept out of the component so it can be
 * tested without rendering. "You" is a seat name like the others, so the
 * verbs need agreeing with it.
 */

function takes(seat: Seat): string {
  return seat === YOU ? 'You take' : `${SEAT_NAMES[seat]} takes`
}

const DIRECTION_WORDS: Record<PassDirection, string> = {
  left: 'to the left',
  right: 'to the right',
  across: 'across',
  none: 'no passing',
}

/** "passes to the left" / "has no passing", for the hand after this one. */
function nextHandPhrase(handNumber: number): string {
  const direction = passDirection(handNumber)
  return direction === 'none'
    ? 'has no passing'
    : `passes ${DIRECTION_WORDS[direction]}`
}

/** "You 3, West 13, North 0, East 10." -- or the moon, which reads better. */
export function handSummary(game: Game): string {
  const scores = game.handScores
  if (!scores) return ''
  if (game.moon !== null) {
    const who = game.moon === YOU ? 'You shot' : `${SEAT_NAMES[game.moon]} shot`
    return `${who} the moon! Everyone else takes 26.`
  }
  return `${SEAT_NAMES.map((name, seat) => `${name} ${scores[seat]}`).join(', ')}.`
}

export function resultText(game: Game): string {
  const won = winners(game)
  if (won.length === 0) return ''
  const low = game.totals[won[0]]
  if (won.length > 1) {
    const names = won.map((s) => SEAT_NAMES[s])
    const last = names.pop()
    return `${names.join(', ')} and ${last} share the win with ${low}.`
  }
  return won[0] === YOU
    ? `You win with ${low}!`
    : `${SEAT_NAMES[won[0]]} wins with ${low}.`
}

/** "West takes the trick (3 points)." */
export function trickText(game: Game): string {
  const last = game.lastTrick
  if (!last) return ''
  const points = last.points
    ? `(${plural(last.points, 'point')})`
    : '(no points)'
  return `${takes(last.winner)} the trick ${points}.`
}

/**
 * The status line: whose turn it is and what was led, who took the trick,
 * the hand's scores, and the result. `chosen` is how many cards you have
 * picked to pass.
 */
export function statusText(game: Game, chosen: number): string {
  switch (game.phase) {
    case 'passing': {
      const to = SEAT_NAMES[passTarget(YOU, passDirection(game.handNumber))]
      return `Choose 3 cards to pass to ${to} (${chosen} of 3 chosen).`
    }
    case 'trick-complete':
      return trickText(game)
    case 'hand-over':
      return `Hand ${game.handNumber}: ${handSummary(game)} The next hand ${nextHandPhrase(game.handNumber + 1)}.`
    case 'game-over':
      // The last hand's scores too: the status line is where they are read.
      return `Game over. ${handSummary(game)} ${resultText(game)}`
    case 'playing':
      return playingText(game)
  }
}

function playingText(game: Game): string {
  // Until the first trick is over, the cards you were given stay named.
  const received = game.trickNumber === 0 ? receivedBy(game, YOU) : null
  const prefix = received
    ? `${SEAT_NAMES[received.from]} passed you ${listCards(received.cards)}. `
    : ''

  if (game.turn !== YOU) {
    const led = game.trick.length
      ? `, ${SUIT_NAMES[suitOf(game.trick[0].card)]} led`
      : ''
    return `${prefix}${SEAT_NAMES[game.turn]} is playing${led}…`
  }
  if (game.trick.length === 0) {
    return game.trickNumber === 0
      ? `${prefix}Your lead: lead the 2♣.`
      : `${prefix}Your lead.`
  }
  return `${prefix}Your turn: ${SUIT_NAMES[suitOf(game.trick[0].card)]} were led.`
}

const DIRECTION_LABELS: Record<PassDirection, string> = {
  left: 'Left',
  right: 'Right',
  across: 'Across',
  none: 'None',
}

/**
 * The tiles beside the table: the hand, its passing and whether hearts broke.
 * The scores are on the table, in each player's own box.
 */
export function statsOf(game: Game): Stat[] {
  return [
    { label: 'Hand', value: game.handNumber },
    {
      label: 'Passing',
      value: DIRECTION_LABELS[passDirection(game.handNumber)],
    },
    { label: '♥ broken', value: game.heartsBroken ? 'Yes' : 'No' },
  ]
}
