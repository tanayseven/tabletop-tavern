/**
 * Mancala, played by the Kalah rules: two rows of six pits, four seeds a pit,
 * and a store at each end.
 *
 * The board is one array of fourteen holes in sowing order, so a sowing is just
 * "the next index, wrapping round":
 *
 *   0-5   the bottom row's pits 1-6 (Player 1), left to right on screen
 *   6     the bottom row's store, at the right-hand end
 *   7-12  the top row's pits 1-6 (Player 2 or the computer), right to left
 *   13    the top row's store, at the left-hand end
 *
 * With that numbering the pit opposite hole `h` is always `12 - h`, and pit 6
 * of either row is the one beside its owner's store.
 */

/** Which row a player owns. Player 1 always has the bottom row. */
export type Side = 'bottom' | 'top'

export const PITS_PER_ROW = 6
export const SEEDS_PER_PIT = 4
export const HOLE_COUNT = 14
export const TOTAL_SEEDS = 2 * PITS_PER_ROW * SEEDS_PER_PIT

const STORE: Record<Side, number> = { bottom: 6, top: 13 }
const FIRST_PIT: Record<Side, number> = { bottom: 0, top: 7 }

export interface Capture {
  /** The mover's own pit the last seed landed in. */
  readonly hole: number
  /** The opponent's pit opposite it, emptied by the capture. */
  readonly opposite: number
  /** Everything moved to the store: the last seed plus the opposite pit. */
  readonly count: number
}

/**
 * What one move did, kept on the game so the status line can describe it and
 * the board can mark where the last seed landed.
 */
export interface Sowing {
  readonly side: Side
  /** The hole that was emptied and sown. */
  readonly hole: number
  readonly sown: number
  /** Where the last seed landed — before any capture took it away again. */
  readonly last: number
  readonly capture: Capture | null
  /** The last seed went into the mover's store, whatever followed. */
  readonly landedInStore: boolean
  /** Landed in the store *and* the game carried on, so the mover goes again. */
  readonly extraTurn: boolean
  /**
   * Set when this move ended the game: how many seeds each row still held,
   * and therefore how many its owner swept into their store.
   */
  readonly sweep: Readonly<Record<Side, number>> | null
}

export interface Game {
  readonly holes: readonly number[]
  /** Whose turn it is; once the game is over, whoever made the last move. */
  readonly turn: Side
  /** Who sowed first, so Play Again can repeat it. */
  readonly firstPlayer: Side
  readonly over: boolean
  readonly lastMove: Sowing | null
}

export type Status =
  | { kind: 'in-progress' }
  | { kind: 'won'; winner: Side; stores: Record<Side, number> }
  | { kind: 'draw'; stores: Record<Side, number> }

export function other(side: Side): Side {
  return side === 'bottom' ? 'top' : 'bottom'
}

export function storeOf(side: Side): number {
  return STORE[side]
}

/** The six pit holes of `side`, pit 1 first. */
export function pitsOf(side: Side): number[] {
  return Array.from({ length: PITS_PER_ROW }, (_, k) => FIRST_PIT[side] + k)
}

/** The row a hole belongs to, or `null` for either store. */
export function sideOf(hole: number): Side | null {
  if (hole >= 0 && hole < 6) return 'bottom'
  if (hole > 6 && hole < 13) return 'top'
  return null
}

/** The pit's number, 1-6, counted in the direction seeds travel. */
export function pitNumber(hole: number): number {
  return hole < 6 ? hole + 1 : hole - 6
}

/** The pit directly across the board. Only meaningful for pits. */
export function opposite(hole: number): number {
  return 12 - hole
}

export function rowTotal(game: Game, side: Side): number {
  return pitsOf(side).reduce((sum, hole) => sum + game.holes[hole], 0)
}

export function store(game: Game, side: Side): number {
  return game.holes[STORE[side]]
}

/** A fresh board: four seeds in every pit, empty stores. */
export function newGame(firstPlayer: Side = 'bottom'): Game {
  const holes = Array.from({ length: HOLE_COUNT }, (_, h) =>
    h === STORE.bottom || h === STORE.top ? 0 : SEEDS_PER_PIT,
  )
  return { holes, turn: firstPlayer, firstPlayer, over: false, lastMove: null }
}

/** The holes the side to move may sow, in sowing order. */
export function legalMoves(game: Game): number[] {
  if (game.over) return []
  return pitsOf(game.turn).filter((hole) => game.holes[hole] > 0)
}

/**
 * Returns the game after the side to move sows `hole`. Returns the *same*
 * game reference if the move is illegal — the game is over, the pit is empty,
 * or it is not the mover's — so callers can detect a no-op without
 * duplicating the guards.
 */
export function play(game: Game, hole: number): Game {
  const side = game.turn
  if (game.over || sideOf(hole) !== side || game.holes[hole] === 0) return game

  const holes = [...game.holes]
  const skip = STORE[other(side)]
  const own = STORE[side]
  const sown = holes[hole]
  holes[hole] = 0

  // The chosen pit is not skipped on a lap: with 13 or more seeds it receives
  // one like any other pit. Only the opponent's store is passed over.
  let pos = hole
  for (let left = sown; left > 0;) {
    pos = (pos + 1) % HOLE_COUNT
    if (pos === skip) continue
    holes[pos]++
    left--
  }

  // A pit holding one seed now was empty before the last seed arrived —
  // including the chosen pit itself after a sowing of exactly 13.
  let capture: Capture | null = null
  if (sideOf(pos) === side && holes[pos] === 1) {
    const across = opposite(pos)
    if (holes[across] > 0) {
      capture = { hole: pos, opposite: across, count: holes[across] + 1 }
      holes[own] += capture.count
      holes[pos] = 0
      holes[across] = 0
    }
  }

  const landedInStore = pos === own

  // As soon as either row is empty the game ends, and each player sweeps
  // whatever is left on their row into their own store.
  const rowOf = (s: Side) => pitsOf(s).reduce((sum, h) => sum + holes[h], 0)
  let sweep: Record<Side, number> | null = null
  if (rowOf('bottom') === 0 || rowOf('top') === 0) {
    sweep = { bottom: rowOf('bottom'), top: rowOf('top') }
    for (const s of ['bottom', 'top'] as const) {
      for (const h of pitsOf(s)) {
        holes[STORE[s]] += holes[h]
        holes[h] = 0
      }
    }
  }

  const over = sweep !== null
  const extraTurn = landedInStore && !over
  return {
    holes,
    turn: over || extraTurn ? side : other(side),
    firstPlayer: game.firstPlayer,
    over,
    lastMove: {
      side,
      hole,
      sown,
      last: pos,
      capture,
      landedInStore,
      extraTurn,
      sweep,
    },
  }
}

export function status(game: Game): Status {
  if (!game.over) return { kind: 'in-progress' }
  const stores = { bottom: store(game, 'bottom'), top: store(game, 'top') }
  if (stores.bottom === stores.top) return { kind: 'draw', stores }
  return {
    kind: 'won',
    winner: stores.bottom > stores.top ? 'bottom' : 'top',
    stores,
  }
}

/**
 * Plays `moves` in order from the opening. Throws on an illegal move, so a
 * mistyped sequence fails loudly instead of quietly stopping short. Used by
 * the tests to reach real positions the way the design doc's test cases do.
 */
export function replay(
  moves: readonly number[],
  firstPlayer: Side = 'bottom',
): Game {
  let game = newGame(firstPlayer)
  for (const hole of moves) {
    const next = play(game, hole)
    if (next === game) throw new Error(`illegal move: ${hole}`)
    game = next
  }
  return game
}
