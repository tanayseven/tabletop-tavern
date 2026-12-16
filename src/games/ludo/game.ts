import type { Rng } from '../shared/difficulty'

/**
 * The rules of Ludo, as pure functions over an immutable `Game`.
 *
 * Every token is stored as its *progress* from its own seat's start square
 * rather than as a square on the board, because that is what the rules are
 * written in: "51 squares from its start square to the square before its home
 * column" is one comparison in progress and four different ones in squares.
 * The shared track square is derived only where two seats meet — captures,
 * safe squares and danger.
 *
 * Progress runs:
 *   -1        in the yard
 *   0 – 50    on the shared track (0 is the seat's start square)
 *   51 – 55   in the seat's own home column
 *   56        home
 *
 * Nothing here knows about the screen. Where the board draws a square is
 * `layout.ts`'s business, and the words are `text.ts`'s.
 */

export type Seat = 0 | 1 | 2 | 3
export type PlayerCount = 2 | 3 | 4

export const SEAT_COUNT = 4
export const TOKENS_PER_SEAT = 4

/** Named by colour, and always round the board in this order. */
export const SEATS: readonly { name: string; letter: string }[] = [
  { name: 'Ruby', letter: 'R' },
  { name: 'Jade', letter: 'J' },
  { name: 'Amber', letter: 'A' },
  { name: 'Umber', letter: 'U' },
]

export const ALL_SEATS: readonly Seat[] = [0, 1, 2, 3]

/**
 * Which corners are in play for each player count. Two players sit opposite
 * each other so neither starts right behind the other; three leave the last
 * corner empty.
 */
export const SEATS_FOR: Readonly<Record<PlayerCount, readonly Seat[]>> = {
  2: [0, 2],
  3: [0, 1, 2],
  4: [0, 1, 2, 3],
}

export const YARD = -1
export const LAST_TRACK = 50
export const FIRST_HOME_COLUMN = 51
export const HOME = 56
export const TRACK_LENGTH = 52
/** The squares between two neighbouring seats' start squares. */
export const SEAT_SPACING = 13
/** A star square sits this many squares after each start square. */
export const STAR_OFFSET = 8

export const START_SQUARES: readonly number[] = ALL_SEATS.map(
  (seat) => seat * SEAT_SPACING,
)
export const STAR_SQUARES: readonly number[] = START_SQUARES.map(
  (start) => start + STAR_OFFSET,
)
const SAFE = new Set([...START_SQUARES, ...STAR_SQUARES])

export function isSafeSquare(square: number): boolean {
  return SAFE.has(square)
}

/** A token, named by its owner and its index (0–3) among their tokens. */
export interface TokenRef {
  readonly seat: Seat
  readonly token: number
}

/**
 * What the last roll did, kept on the game so the status line can say it.
 * `rolled` is the in-between state: a roll is showing and waits for a token to
 * be chosen.
 */
export type GameEvent =
  | { readonly kind: 'rolled'; readonly seat: Seat; readonly roll: number }
  | {
      readonly kind: 'moved'
      readonly seat: Seat
      readonly roll: number
      readonly token: number
      readonly from: number
      readonly to: number
      readonly captured: readonly TokenRef[]
    }
  /** No token could use the roll. A 6 still earns another roll. */
  | { readonly kind: 'stuck'; readonly seat: Seat; readonly roll: number }
  /** A third 6 in a row: not played, and the turn passes. */
  | { readonly kind: 'forfeit'; readonly seat: Seat }

export interface Game {
  /** The seats in play, in turn order. Empty corners are simply absent. */
  readonly active: readonly Seat[]
  /** Progress of every token, indexed by seat. Seats out of play stay in the yard. */
  readonly tokens: readonly (readonly number[])[]
  readonly turn: Seat
  /** Sixes rolled so far this turn; a third ends the turn. */
  readonly sixes: number
  /** The roll waiting for a token to be chosen; `null` when it is time to roll. */
  readonly roll: number | null
  readonly winner: Seat | null
  readonly last: GameEvent | null
}

export type Phase = 'roll' | 'move' | 'over'

function yardTokens(): number[][] {
  return ALL_SEATS.map(() => Array<number>(TOKENS_PER_SEAT).fill(YARD))
}

export function newGame(
  active: readonly Seat[],
  first: Seat = active[0],
): Game {
  return {
    active: [...active],
    tokens: yardTokens(),
    turn: first,
    sixes: 0,
    roll: null,
    winner: null,
    last: null,
  }
}

/**
 * Builds a game from token positions, for tests and prepared positions. Seats
 * not listed keep every token in the yard, and the winner is worked out rather
 * than trusted.
 */
export function gameOf(init: {
  active: readonly Seat[]
  tokens?: Partial<Record<Seat, readonly number[]>>
  turn?: Seat
  sixes?: number
  roll?: number | null
}): Game {
  const tokens = yardTokens()
  for (const seat of ALL_SEATS) {
    const given = init.tokens?.[seat]
    if (given) tokens[seat] = [...given]
  }
  const game: Game = {
    ...newGame(init.active, init.turn ?? init.active[0]),
    tokens,
    sixes: init.sixes ?? 0,
    roll: init.roll ?? null,
  }
  return { ...game, winner: init.active.find((s) => allHome(game, s)) ?? null }
}

export function phaseOf(game: Game): Phase {
  if (game.winner !== null) return 'over'
  return game.roll === null ? 'roll' : 'move'
}

/** The shared track square (0–51) for a seat's progress, or `null` off the track. */
export function trackSquare(seat: Seat, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK) return null
  return (START_SQUARES[seat] + progress) % TRACK_LENGTH
}

/** Whether a token at `progress` may move by `roll`. */
export function canMove(progress: number, roll: number): boolean {
  if (progress === HOME) return false
  if (progress === YARD) return roll === 6
  // The exact-roll rule: overshooting home is not allowed.
  return progress + roll <= HOME
}

/** Where a token at `progress` ends up after `roll`. Leaving the yard uses the whole roll. */
export function destination(progress: number, roll: number): number {
  return progress === YARD ? 0 : progress + roll
}

/** The tokens the player to move may move with `roll`. */
export function legalTokens(game: Game, roll: number): number[] {
  if (game.winner !== null) return []
  return game.tokens[game.turn].flatMap((progress, token) =>
    canMove(progress, roll) ? [token] : [],
  )
}

/** The tokens that may move with the roll that is showing. */
export function movableTokens(game: Game): number[] {
  return game.roll === null ? [] : legalTokens(game, game.roll)
}

/**
 * The opposing tokens a token of `seat` would send back by ending at
 * `progress`. Only the square a move ends on counts, nothing is ever captured
 * on a safe square, and every opponent sharing the square goes back at once.
 */
export function victims(game: Game, seat: Seat, progress: number): TokenRef[] {
  const square = trackSquare(seat, progress)
  if (square === null || isSafeSquare(square)) return []
  const hit: TokenRef[] = []
  for (const other of game.active) {
    if (other === seat) continue
    game.tokens[other].forEach((p, token) => {
      if (trackSquare(other, p) === square) hit.push({ seat: other, token })
    })
  }
  return hit
}

/**
 * How many opposing tokens could land on track `square` with one roll: those
 * from one to six squares behind it that would not turn into their home
 * column first. Always 0 on a safe square, where landing captures nothing.
 */
export function threats(game: Game, seat: Seat, square: number): number {
  if (isSafeSquare(square)) return 0
  let count = 0
  for (const other of game.active) {
    if (other === seat) continue
    for (const p of game.tokens[other]) {
      const from = trackSquare(other, p)
      if (from === null) continue
      const distance = (square - from + TRACK_LENGTH) % TRACK_LENGTH
      if (distance >= 1 && distance <= 6 && p + distance <= LAST_TRACK) count++
    }
  }
  return count
}

export function homeCount(game: Game, seat: Seat): number {
  return game.tokens[seat].filter((p) => p === HOME).length
}

function allHome(game: Game, seat: Seat): boolean {
  return homeCount(game, seat) === TOKENS_PER_SEAT
}

export function nextSeat(game: Game): Seat {
  const index = game.active.indexOf(game.turn)
  return game.active[(index + 1) % game.active.length]
}

/** Hands the turn to the next seat in play, clearing the count of sixes. */
function passTurn(game: Game): Game {
  return { ...game, turn: nextSeat(game), sixes: 0, roll: null }
}

/** One fair six-sided die. */
export function rollDie(rng: Rng = Math.random): number {
  return 1 + Math.floor(rng() * 6)
}

/**
 * Records a roll of `value` for the player to move. Returns the *same* game if
 * there is nothing to roll for — the game is over, or a roll is already
 * waiting to be used — so callers can detect a no-op, as `play` does in the
 * Tic Tac Toe games.
 *
 * A roll no token can use is settled here and then: the turn passes, or stays
 * for another roll if it was a 6. A third 6 in a row is not played at all.
 */
export function roll(game: Game, value: number): Game {
  if (phaseOf(game) !== 'roll') return game

  const seat = game.turn
  const sixes = value === 6 ? game.sixes + 1 : game.sixes
  if (sixes >= 3) {
    return { ...passTurn(game), last: { kind: 'forfeit', seat } }
  }

  if (legalTokens(game, value).length === 0) {
    const stuck: GameEvent = { kind: 'stuck', seat, roll: value }
    // A 6 earns another roll even when nothing could use it.
    if (value === 6) return { ...game, sixes, last: stuck }
    return { ...passTurn(game), last: stuck }
  }

  return {
    ...game,
    sixes,
    roll: value,
    last: { kind: 'rolled', seat, roll: value },
  }
}

/**
 * Moves `token` by the roll that is showing. Returns the same game if no roll
 * is waiting or that token may not use it.
 */
export function move(game: Game, token: number): Game {
  const value = game.roll
  if (value === null || !legalTokens(game, value).includes(token)) return game

  const seat = game.turn
  const from = game.tokens[seat][token]
  const to = destination(from, value)
  const captured = victims(game, seat, to)

  const tokens = game.tokens.map((row) => [...row])
  tokens[seat][token] = to
  for (const hit of captured) tokens[hit.seat][hit.token] = YARD

  const moved: Game = {
    ...game,
    tokens,
    roll: null,
    last: { kind: 'moved', seat, roll: value, token, from, to, captured },
  }

  if (allHome(moved, seat)) return { ...moved, winner: seat }
  // Only a 6 earns another roll; captures and getting home do not.
  return value === 6 ? moved : passTurn(moved)
}

/** Re-rolls among tied players before the tie is settled by turn order. */
export const MAX_OPENING_ROUNDS = 10

export interface OpeningRoll {
  readonly first: Seat
  /** Every round of rolls, the first with everyone and later ones only the tied. */
  readonly rounds: readonly (readonly { seat: Seat; roll: number }[])[]
}

/**
 * Every player rolls once and the highest goes first. Players tied for highest
 * roll again, and only they do, until one is ahead.
 */
export function openingRoll(
  active: readonly Seat[],
  rng: Rng = Math.random,
): OpeningRoll {
  let contenders = [...active]
  const rounds: { seat: Seat; roll: number }[][] = []
  // A fair die ties ten times running far less than once in a million games;
  // the cap exists so a constant test rng cannot hang, and then the first
  // tied seat in turn order starts.
  while (rounds.length < MAX_OPENING_ROUNDS) {
    const rolls = contenders.map((seat) => ({ seat, roll: rollDie(rng) }))
    rounds.push(rolls)
    const best = Math.max(...rolls.map((r) => r.roll))
    contenders = rolls.filter((r) => r.roll === best).map((r) => r.seat)
    if (contenders.length === 1) break
  }
  return { first: contenders[0], rounds }
}
