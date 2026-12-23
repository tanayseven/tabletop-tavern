import { PERSON, placing, totalDice, type Game, type Seat } from './game'
import { bidText, ORDINALS, seatName } from './text'

/** One line for the History section; `seat` is null when it is nobody's move. */
export type Change = {
  seat: Seat | null
  kind: 'move' | 'note' | 'result'
  text: string
}

/**
 * What happened between two consecutive states of a game: a bid, a challenge
 * and what it cost, a new round. Only the count a challenge made public is
 * ever given; nobody's dice are listed, not even afterwards.
 */
export function changesBetween(before: Game, after: Game): Change[] {
  if (before.phase === 'reveal' && after.phase === 'bidding') {
    const text = `New round, ${totalDice(after)} dice in play`
    return [{ seat: null, kind: 'note', text }]
  }
  if (before.phase !== 'bidding' || before === after) return []

  if (after.phase === 'bidding') {
    if (!after.bid || after.bid === before.bid) return []
    const text = `Bid ${bidText(after.bid)}`
    return [{ seat: after.bid.by, kind: 'move', text }]
  }

  const { reveal } = after
  if (!reveal) return []
  const { bid, tally, stands, loser, challenger, out } = reveal
  const changes: Change[] = [
    { seat: challenger, kind: 'move', text: `Called Liar on ${bidText(bid)}` },
    {
      seat: null,
      kind: 'note',
      text: `The count is ${tally.total}: the bid ${stands ? 'stands' : 'fails'}`,
    },
    {
      seat: loser,
      kind: 'move',
      text: out
        ? 'Lost the last die and went out'
        : `Lost a die, ${after.counts[loser]} left`,
    },
  ]
  if (after.phase === 'over') {
    changes.push({ seat: null, kind: 'result', text: resultText(after) })
  }
  return changes
}

function resultText(game: Game): string {
  if (game.winner === PERSON) return 'You win'
  const place = placing(game)
  const finish = place ? `You finish ${ORDINALS[place]}` : 'You are out'
  return game.winner === null
    ? finish
    : `${seatName(game.winner)} wins. ${finish}`
}
