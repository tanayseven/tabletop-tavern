import {
  canRaise,
  PERSON,
  placing,
  type Bid,
  type Face,
  type Game,
  type OpeningRoll,
  type Reveal,
  type Seat,
} from './game'

/**
 * Everything the game says, as plain functions of the state, so the wording
 * can be tested without rendering and the component stays a thin layer.
 */

const NAMES = ['You', 'Computer A', 'Computer B', 'Computer C'] as const
const SINGULAR = ['', 'one', 'two', 'three', 'four', 'five', 'six'] as const
const PLURAL = [
  '',
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
] as const
export const ORDINALS = ['', '1st', '2nd', '3rd', '4th'] as const

export function seatName(seat: Seat): string {
  return NAMES[seat]
}

/** "fours" — the plural, for labels such as "Face 4, fours". */
export function facePlural(face: Face): string {
  return PLURAL[face]
}

function faceWord(quantity: number, face: Face): string {
  return quantity === 1 ? SINGULAR[face] : PLURAL[face]
}

/** "3 fours", "1 six". */
export function bidText(bid: Bid): string {
  return `${bid.quantity} ${faceWord(bid.quantity, bid.face)}`
}

function possessive(seat: Seat): string {
  return seat === PERSON ? 'your' : `${seatName(seat)}'s`
}

/**
 * What a challenge showed: the count, the verdict and who lost a die. Kept
 * terse on purpose: with the prompt or result that follows it, it has to fit
 * the status line's three lines in the 330px column at the 400x600 minimum.
 * `place` is the person's finishing place, once their last die has gone.
 */
export function revealText(
  reveal: Reveal,
  place: number | null = null,
): string {
  const { bid, tally } = reveal
  const who = seatName(reveal.challenger)
  const count =
    bid.face === 1
      ? `${tally.total} (ones only)`
      : `${tally.total} (${tally.face} ${faceWord(tally.face, bid.face)} + ` +
        `${tally.ones} ${faceWord(tally.ones, 1)})`
  const verdict = reveal.stands ? 'the bid stands' : 'the bid fails'
  let lost: string
  if (reveal.loser === PERSON) {
    lost = !reveal.out
      ? 'You lose a die.'
      : place !== null
        ? `You lose your last die and finish ${ORDINALS[place]}.`
        : 'You lose your last die and are out.'
  } else {
    lost = reveal.out
      ? `${seatName(reveal.loser)} loses its last die and is out.`
      : `${seatName(reveal.loser)} loses a die.`
  }
  return (
    `${who} called Liar on ${possessive(bid.by)} ${bidText(bid)}. ` +
    `The count is ${count}: ${verdict}. ${lost}`
  )
}

/** "You 4, Computer A 6. Computer A bids first." — with any re-rolls. */
export function openingText(opening: OpeningRoll): string {
  const rounds = opening.rounds.map((rolls, i) => {
    const list = rolls.map((r) => `${seatName(r.seat)} ${r.roll}`).join(', ')
    return i === 0 ? `${list}.` : `Tie, rolled again: ${list}.`
  })
  return `${rounds.join(' ')} ${seatName(opening.first)} ${
    opening.first === PERSON ? 'bid' : 'bids'
  } first.`
}

/**
 * The status line's lead-in for a game's first round: who rolled highest, and
 * with what. Short, unlike `openingText`, because Play Again goes straight to
 * the table and the status line has only three lines to spare.
 */
export function openingLead(opening: OpeningRoll): string {
  const last = opening.rounds[opening.rounds.length - 1]
  const roll = last.find((r) => r.seat === opening.first)?.roll
  const tie = opening.rounds.length > 1 ? ' after a tie' : ''
  return `${seatName(opening.first)} won the opening roll with a ${roll}${tie}.`
}

/**
 * The status line: what just happened, whose turn it is and the bid to beat —
 * or, after a challenge, the count and who lost a die.
 */
export function statusText(game: Game, lead = ''): string {
  if (game.phase !== 'bidding' && game.reveal) {
    // "Press Next round" is the hint under the controls, not part of this:
    // the challenge message alone already fills the three lines.
    if (game.phase === 'reveal') return revealText(game.reveal)
    const base = revealText(game.reveal, placing(game))
    return game.winner === PERSON ? `${base} You win!` : base
  }

  const said = game.bid
    ? `${seatName(game.bid.by)} bid ${bidText(game.bid)}.`
    : lead || 'New round — everyone has rolled.'
  if (game.turn !== PERSON) {
    return game.bid
      ? `${said} ${seatName(game.turn)} is thinking…`
      : `${said} ${seatName(game.turn)} opens the bidding…`
  }
  if (!game.bid) return `${said} Your turn — open the bidding.`
  if (!canRaise(game)) {
    return `${said} Your turn — no higher bid is possible, so call Liar.`
  }
  return `${said} Your turn — raise it, or call Liar.`
}

/** The small line under a seat's name: whose turn, or their latest bid. */
export function seatNote(game: Game, seat: Seat): string {
  if (game.counts[seat] === 0 && !(game.reveal?.loser === seat)) return 'out'
  if (game.phase === 'bidding' && game.turn === seat) return 'to bid'
  const latest = game.latest[seat]
  return latest ? `bid ${bidText(latest)}` : ''
}

/** The whole row, read aloud: name, dice left, turn and latest bid. */
export function seatLabel(game: Game, seat: Seat): string {
  const count = game.counts[seat]
  const parts = [
    seatName(seat),
    count === 0 ? 'out' : `${count} ${count === 1 ? 'die' : 'dice'}`,
  ]
  if (game.phase === 'bidding' && game.turn === seat) parts.push('to bid')
  const latest = game.latest[seat]
  if (latest) parts.push(`latest bid ${bidText(latest)}`)
  return parts.join(', ')
}

/** A die's spoken name: its number when shown, "hidden" otherwise. */
export function dieLabel(value: Face | null, shown: boolean, counts: boolean) {
  if (value === null) return 'lost die'
  if (!shown) return 'hidden die'
  return counts ? `${value}, counts` : String(value)
}
