import type { Rng } from '../shared/difficulty'
import { FINISH, ladderAt, snakeAt, START, type Layout } from './layouts'

/**
 * The rules of the race: moving, the exact finish, the house rules and
 * places. Pure and immutable; the dice are passed in, so every test can fix
 * them, and the component is the only place `Math.random` rolls them.
 */

export type Overshoot = 'bounce' | 'stay'

export interface Rules {
  readonly layout: Layout
  /** What a roll that would carry a token past 100 does. */
  readonly overshoot: Overshoot
  /** Another roll on a six; a third six in a row forfeits the turn. */
  readonly sixAgain: boolean
  /** Landing on occupied square sends the tokens already there to the start. */
  readonly sendBack: boolean
  /** Carry on after the first finisher until every place is decided. */
  readonly playOn: boolean
  /** Roll two dice and move by either. */
  readonly chooseDie: boolean
}

/** What happens to one token moving `steps` from a square, before anyone else is considered. */
export interface Outcome {
  /** Every square the token steps onto, in order. Empty when it stays put. */
  readonly path: readonly number[]
  /** The square the count ends on, before any snake or ladder. */
  readonly landed: number
  /** Where the token finally stands. */
  readonly final: number
  readonly bounced: boolean
  readonly stayed: boolean
  readonly jump: 'ladder' | 'snake' | null
}

/** One move, as the status line and the animation need to know it. */
export interface Report {
  readonly seat: number
  /** Everything rolled for this move -- two dice under "choose your die". */
  readonly dice: readonly number[]
  /** The die the token moved by. */
  readonly moved: number
  readonly from: number
  /** `null` when a third six forfeited the turn and nothing moved. */
  readonly outcome: Outcome | null
  /** Where the token went back to on a forfeit. */
  readonly forfeitedTo: number | null
  /** Seats sent back to the start by this move. */
  readonly sentBack: readonly number[]
  readonly rollAgain: boolean
  /** The place the mover took by reaching 100, counted from 1. */
  readonly place: number | null
  /** The last player, given last place without rolling. */
  readonly lastSeat: number | null
}

export interface Game {
  /** Each seat's square; `START` (0) is off the board, before square 1. */
  readonly positions: readonly number[]
  /** The seat whose turn it is. */
  readonly turn: number
  /** Where the seat on turn stood when its turn began, for a forfeit. */
  readonly turnStart: number
  /** Sixes moved by so far this turn. */
  readonly sixes: number
  /** Seats in the order they finished. */
  readonly places: readonly number[]
  readonly over: boolean
  /** Two dice awaiting a choice under "choose your die". */
  readonly pending: readonly [number, number] | null
  /** The latest roll, shown on the dice. Empty before anyone has rolled. */
  readonly lastRoll: readonly number[]
  readonly last: Report | null
}

export const MIN_SEATS = 2
export const MAX_SEATS = 4

/** Every token at the start, Player 1 to roll. */
export function newGame(seats: number): Game {
  return {
    positions: Array<number>(seats).fill(START),
    turn: 0,
    turnStart: START,
    sixes: 0,
    places: [],
    over: false,
    pending: null,
    lastRoll: [],
    last: null,
  }
}

/** One fair six-sided die. */
export function rollDie(rng: Rng = Math.random): number {
  return 1 + Math.floor(rng() * 6)
}

/** As many dice as the rules roll at once. */
export function rollDice(rules: Rules, rng: Rng = Math.random): number[] {
  return rules.chooseDie ? [rollDie(rng), rollDie(rng)] : [rollDie(rng)]
}

/**
 * Where a token moving `steps` from `from` ends up. Only the square it
 * finishes on counts: snakes and ladders passed over do nothing.
 */
export function outcome(
  layout: Layout,
  overshoot: Overshoot,
  from: number,
  steps: number,
): Outcome {
  const bounced = from + steps > FINISH
  if (bounced && overshoot === 'stay') {
    return {
      path: [],
      landed: from,
      final: from,
      bounced: false,
      stayed: true,
      jump: null,
    }
  }

  // Count up to 100 and back down for whatever is left of the roll.
  const path: number[] = []
  let square = from
  let direction = 1
  for (let k = 0; k < steps; k++) {
    if (square === FINISH) direction = -1
    square += direction
    path.push(square)
  }

  const ladder = ladderAt(layout, square)
  const snake = snakeAt(layout, square)
  return {
    path,
    landed: square,
    final: (ladder ?? snake)?.to ?? square,
    bounced,
    stayed: false,
    jump: ladder ? 'ladder' : snake ? 'snake' : null,
  }
}

export function hasFinished(game: Game, seat: number): boolean {
  return game.places.includes(seat)
}

/** The next seat still racing after `seat`, wrapping round. */
export function nextSeat(game: Game, seat: number): number {
  const seats = game.positions.length
  for (let k = 1; k <= seats; k++) {
    const candidate = (seat + k) % seats
    if (!hasFinished(game, candidate)) return candidate
  }
  return seat
}

/** Hands the turn on, resetting the per-turn six count. */
function passTurn(game: Game): Game {
  const turn = nextSeat(game, game.turn)
  return { ...game, turn, turnStart: game.positions[turn], sixes: 0 }
}

/**
 * Rolls for the seat on turn. Under "choose your die" the two dice wait in
 * `pending` for `choose`; otherwise the token moves at once.
 *
 * Returns the *same* game if nothing may roll now -- the game is over, or a
 * choice is still pending -- or if the wrong number of dice is passed.
 */
export function roll(game: Game, rules: Rules, dice: readonly number[]): Game {
  if (game.over || game.pending) return game
  if (dice.length !== (rules.chooseDie ? 2 : 1)) return game

  if (rules.chooseDie) {
    return { ...game, pending: [dice[0], dice[1]], lastRoll: [...dice] }
  }
  return move({ ...game, lastRoll: [...dice] }, rules, dice[0])
}

/**
 * Moves by the pending die at `index`; the other is discarded. Returns the
 * same game if there is nothing to choose.
 */
export function choose(game: Game, rules: Rules, index: 0 | 1): Game {
  if (game.over || !game.pending) return game
  const steps = game.pending[index]
  return move({ ...game, pending: null }, rules, steps)
}

function move(game: Game, rules: Rules, steps: number): Game {
  const seat = game.turn
  const base = {
    seat,
    dice: game.lastRoll,
    moved: steps,
    from: game.positions[seat],
    sentBack: [],
    rollAgain: false,
    place: null,
    lastSeat: null,
  }

  const isSix = rules.sixAgain && steps === 6
  const sixes = isSix ? game.sixes + 1 : 0

  // A third six in a row: that six is not moved, and the token returns to
  // where it stood when the turn began.
  if (isSix && sixes === 3) {
    const positions = [...game.positions]
    positions[seat] = game.turnStart
    return passTurn({
      ...game,
      positions,
      last: { ...base, outcome: null, forfeitedTo: game.turnStart },
    })
  }

  const result = outcome(rules.layout, rules.overshoot, base.from, steps)
  const positions = [...game.positions]
  positions[seat] = result.final

  // "Finishes" means after any snake or ladder. Finished tokens are safe, and
  // a token that stayed put didn't finish a move anywhere.
  const sentBack: number[] = []
  if (rules.sendBack && !result.stayed && result.final !== FINISH) {
    positions.forEach((square, other) => {
      if (
        other !== seat &&
        square === result.final &&
        !hasFinished(game, other)
      ) {
        positions[other] = START
        sentBack.push(other)
      }
    })
  }

  let next: Game = { ...game, positions, sixes }
  const report = { ...base, outcome: result, forfeitedTo: null, sentBack }

  if (result.final === FINISH) {
    const places = [...game.places, seat]
    const place = places.length
    if (!rules.playOn) {
      return { ...next, places, over: true, last: { ...report, place } }
    }

    next = { ...next, places }
    const left = positions.map((_, s) => s).filter((s) => !places.includes(s))
    if (left.length === 1) {
      return {
        ...next,
        places: [...places, left[0]],
        over: true,
        last: { ...report, place, lastSeat: left[0] },
      }
    }
    return passTurn({ ...next, last: { ...report, place } })
  }

  if (isSix) {
    return { ...next, last: { ...report, rollAgain: true } }
  }
  return passTurn({ ...next, last: report })
}

/** The first finisher, once there is one. */
export function winner(game: Game): number | null {
  return game.places[0] ?? null
}
