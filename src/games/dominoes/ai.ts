import { pick } from '../shared/difficulty'
import type { Difficulty, DifficultyOption, Rng } from '../shared/difficulty'
import {
  act,
  canDraw,
  endsAfter,
  isDouble,
  legalPlays,
  other,
  pips,
  sameTile,
  TILES,
  type Action,
  type Play,
  type Round,
  type Seat,
  type Tile,
} from './game'
import { shuffle } from '../shared/random'

export type { Difficulty, Rng } from '../shared/difficulty'

/**
 * Unlike Tic Tac Toe's, no level here promises to be unbeatable: the tiles are
 * hidden and dealt by chance, so even perfect play loses hands to a bad deal.
 */
export const DIFFICULTIES: readonly DifficultyOption[] = [
  {
    id: 'very-easy',
    label: 'Very Easy',
    blurb: 'Plays any tile that fits, at random.',
  },
  {
    id: 'easy',
    label: 'Easy',
    blurb: 'Always plays its heaviest tile that fits.',
  },
  {
    id: 'medium',
    label: 'Medium',
    blurb: 'Sheds heavy tiles and doubles, and blocks numbers you lack.',
  },
  {
    id: 'hard',
    label: 'Hard',
    blurb:
      'Imagines how the hidden tiles lie and plays each out. Strong, but a bad deal can still beat it.',
  },
]

/**
 * The most play-outs Hard runs for one decision, shared between its candidate
 * tiles. A play-out is at most a few dozen cheap actions, so this keeps a
 * move well under the computer's thinking pause on any device.
 */
export const HARD_PLAYOUTS = 480

/** Hard still tries each candidate this many times when it has many. */
const MIN_WORLDS = 12

/** The first item with the highest score; ties go to the earlier one. */
function best<T>(items: readonly T[], score: (item: T) => number): T {
  let top = items[0]
  let topScore = -Infinity
  for (const item of items) {
    const value = score(item)
    if (value > topScore) {
      top = item
      topScore = value
    }
  }
  return top
}

function asAction(play: Play): Action {
  return { kind: 'play', tile: play.tile, end: play.end }
}

/**
 * Medium's judgement of one play, from the point of view of whoever is to
 * move. Heavy tiles and doubles are worth shedding; an open end the opponent
 * is known to lack is worth a lot, since it may block them; and every tile
 * still in hand that can follow up on the new ends is worth a little.
 */
export function mediumScore(round: Round, play: Play): number {
  const me = round.turn
  const after = endsAfter(round, play)
  let score = pips(play.tile) + (isDouble(play.tile) ? 3 : 0)
  for (const end of after) {
    if (round.lacks[other(me)].includes(end)) score += 10
  }
  const rest = round.hands[me].filter((tile) => !sameTile(tile, play.tile))
  const followUps = rest.filter((tile) =>
    after.some((end) => tile.includes(end)),
  )
  return score + 2 * followUps.length
}

/**
 * The same choice every level makes when it has no choice: draw if it may,
 * otherwise pass. Callers must check the round is still in play.
 */
function forced(round: Round): Action {
  return canDraw(round) ? { kind: 'draw' } : { kind: 'pass' }
}

function mediumAction(round: Round): Action {
  const plays = legalPlays(round)
  if (plays.length === 0) return forced(round)
  return asAction(best(plays, (play) => mediumScore(round, play)))
}

/**
 * Plays a round to its end with both sides at Medium, and scores it for `me`:
 * the points won, or minus the points lost. A round always ends -- every play
 * removes a tile, the boneyard only shrinks, and two passes block it -- so the
 * cap is only a guard.
 */
function playout(round: Round, me: Seat): number {
  let current = round
  for (let i = 0; i < 200 && !current.result; i++) {
    current = act(current, mediumAction(current))
  }
  const result = current.result
  if (!result || result.winner === null) return 0
  return result.winner === me ? result.points : -result.points
}

/**
 * The tiles `seat` cannot see: everything not in their hand or on the table.
 * Between them, the opponent's hand and the boneyard hold exactly these.
 */
export function unseenBy(round: Round, seat: Seat): Tile[] {
  const seen = [...round.hands[seat], ...round.line.map((laid) => laid.tile)]
  return TILES.filter((tile) => !seen.some((s) => sameTile(s, tile)))
}

/**
 * One way the hidden tiles might lie, as `seat` sees it: the opponent gets a
 * hand of the right size and the rest form the boneyard, in a random order.
 * Tiles showing a number the opponent is known to lack go to the boneyard,
 * so every world agrees with what has been learned.
 */
export function imagine(round: Round, seat: Seat, rng: Rng): Round {
  const opponent = other(seat)
  const lack = round.lacks[opponent]
  const unseen = shuffle(unseenBy(round, seat), rng)
  const size = round.hands[opponent].length

  const possible = unseen.filter((tile) => !tile.some((n) => lack.includes(n)))
  const impossible = unseen.filter((tile) => tile.some((n) => lack.includes(n)))
  // Can only fall short if the knowledge is stale; then any split will do.
  const pool = possible.length >= size ? [...possible, ...impossible] : unseen
  const hand = pool.slice(0, size)
  const boneyard = shuffle(pool.slice(size), rng)

  const hands: Round['hands'] =
    seat === 0 ? [round.hands[0], hand] : [hand, round.hands[1]]
  return { ...round, hands, boneyard }
}

function hardAction(round: Round, plays: readonly Play[], rng: Rng): Action {
  const me = round.turn
  const count = Math.max(MIN_WORLDS, Math.floor(HARD_PLAYOUTS / plays.length))
  // Every candidate is tried against the same imagined worlds, so the
  // comparison between them is fair.
  const worlds = Array.from({ length: count }, () => imagine(round, me, rng))
  const chosen = best(plays, (play) => {
    let total = 0
    for (const world of worlds) {
      total += playout(act(world, asAction(play)), me)
    }
    return total
  })
  return asAction(chosen)
}

/**
 * The computer's action for the player whose turn it is. It reads only what
 * that player could know: its own tiles, the table, the counts, and what the
 * opponent has shown by passing or drawing. Callers must check the round is
 * still in play.
 */
export function chooseAction(
  round: Round,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Action {
  const plays = legalPlays(round)
  if (plays.length === 0) return forced(round)
  if (plays.length === 1) return asAction(plays[0])

  switch (difficulty) {
    case 'very-easy':
      return asAction(pick(plays, rng))
    case 'easy':
      return asAction(best(plays, (play) => pips(play.tile)))
    case 'medium':
      return mediumAction(round)
    case 'hard':
      return hardAction(round, plays, rng)
  }
}
