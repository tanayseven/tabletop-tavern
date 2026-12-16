import {
  FIRST_HOME_COLUMN,
  HOME,
  LAST_TRACK,
  SEATS,
  YARD,
  type GameEvent,
  type OpeningRoll,
  type Seat,
} from './game'

/**
 * Everything the status line and the screen reader say, kept out of the
 * component so the wording can be tested without rendering it. Colour is
 * never the only signal, so every message names seats and tokens in words.
 */

export function seatName(seat: Seat): string {
  return SEATS[seat].name
}

/** R1, J3 … — the label printed on the token itself. */
export function tokenLabel(seat: Seat, token: number): string {
  return `${SEATS[seat].letter}${token + 1}`
}

export function whereIs(progress: number): string {
  if (progress === YARD) return 'in the yard'
  if (progress === HOME) return 'home'
  if (progress > LAST_TRACK) {
    const left = HOME - progress
    return `in the home column, ${left} ${left === 1 ? 'square' : 'squares'} from home`
  }
  if (progress === 0) return 'on its start square'
  return `on the track, ${progress} ${progress === 1 ? 'square' : 'squares'} past its start`
}

/** The accessible name of a token: owner, number, place, and whether it can move now. */
export function tokenDescription(
  seat: Seat,
  token: number,
  progress: number,
  canMove: boolean,
): string {
  return (
    `${seatName(seat)} token ${token + 1}, ${whereIs(progress)}` +
    (canMove ? ', can move' : '')
  )
}

export function openingText(opening: OpeningRoll): string {
  const rounds = opening.rounds
    .map((round) =>
      round.map(({ seat, roll }) => `${seatName(seat)} ${roll}`).join(', '),
    )
    .join('; tied, so again: ')
  return `Opening roll: ${rounds}. ${seatName(opening.first)} goes first.`
}

/** What the last roll did, in one or two sentences. */
export function eventText(event: GameEvent): string {
  const name = seatName(event.seat)
  switch (event.kind) {
    case 'rolled':
      return `${name} rolled ${event.roll}.`
    case 'forfeit':
      return `${name} rolled a third 6 in a row and loses the rest of the turn.`
    case 'stuck':
      return (
        `${name} rolled ${event.roll}: no token can move.` +
        (event.roll === 6 ? ' A 6 still earns another roll.' : '')
      )
    case 'moved': {
      let text = `${name} rolled ${event.roll} and moved ${tokenLabel(event.seat, event.token)}`
      if (event.from === YARD) text += ' out of the yard'
      else if (event.to === HOME) text += ' home'
      else if (
        event.from < FIRST_HOME_COLUMN &&
        event.to >= FIRST_HOME_COLUMN
      ) {
        text += ' into the home column'
      }
      if (event.captured.length > 0) {
        const hit = event.captured
          .map(({ seat, token }) => tokenLabel(seat, token))
          .join(' and ')
        text += `, sending ${hit} back to the yard`
      }
      return text + '.'
    }
  }
}
