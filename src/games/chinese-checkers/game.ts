/**
 * The rules of two-player Chinese Checkers: a six-pointed star of 121 holes,
 * ten pegs a side, and a race from one point of the star to the point opposite.
 *
 * The rules speak of *sides* -- the bottom point and the top point -- and never
 * of colours. Player 1 always starts at the bottom whatever colour they play,
 * so which colour a side wears is a presentation choice that lives in the
 * component, just as the shared setup flow's X and O do.
 */

/** Which point of the star a side started from. Player 1 is always `bottom`. */
export type Side = 'bottom' | 'top'

export type Hole = Side | null

export interface HoleInfo {
  /** Axial coordinates on the star's triangular grid. `r` runs -8 (top) to 8. */
  readonly q: number
  readonly r: number
  /** 1-based row from the top point, as the holes are named on screen. */
  readonly row: number
  /** 1-based position along the row, counted from the left. */
  readonly hole: number
  /**
   * The first of the two half-hole grid columns this hole spans, 1-based. Rows
   * are offset by half a hole from their neighbours, which is why the star is
   * laid out on half-hole columns.
   */
  readonly column: number
}

export const HOLE_COUNT = 121
export const ROW_COUNT = 17
/** The widest rows (5 and 13) hold 13 holes, i.e. 26 half-hole columns. */
export const COLUMN_COUNT = 26
export const PEGS_PER_SIDE = 10

/**
 * The six directions of the star's grid, in axial coordinates: right, left,
 * down-right, up-left, up-right, down-left.
 */
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
]

function buildHoles(): HoleInfo[] {
  const holes: HoleInfo[] = []
  for (let r = -8; r <= 8; r++) {
    let hole = 0
    for (let q = -8; q <= 8; q++) {
      const s = -q - r
      // The star is two overlapping triangles: one pointing up, one down.
      const up = q >= -4 && r >= -4 && s >= -4
      const down = q <= 4 && r <= 4 && s <= 4
      if (!up && !down) continue
      hole += 1
      holes.push({ q, r, row: r + 9, hole, column: 2 * q + r + 13 })
    }
  }
  return holes
}

/** Every hole, numbered row by row from the top point, left to right. */
export const HOLES: readonly HoleInfo[] = buildHoles()

const INDEX = new Map(HOLES.map((h, i) => [`${h.q},${h.r}`, i]))

function offset(index: number, direction: number, distance: number): number {
  const { q, r } = HOLES[index]
  const [dq, dr] = DIRECTIONS[direction]
  return INDEX.get(`${q + dq * distance},${r + dr * distance}`) ?? -1
}

/** Per hole, per direction: the neighbour, or -1 off the edge of the star. */
const NEIGHBOURS: readonly (readonly number[])[] = HOLES.map((_, i) =>
  DIRECTIONS.map((_, d) => offset(i, d, 1)),
)
/** Per hole, per direction: the hole a jump in that direction lands on. */
const BEYOND: readonly (readonly number[])[] = HOLES.map((_, i) =>
  DIRECTIONS.map((_, d) => offset(i, d, 2)),
)

/** The holes next to `index` -- six in the open, fewer on an edge. */
export function neighbours(index: number): number[] {
  return NEIGHBOURS[index].filter((n) => n >= 0)
}

/** The hole at `row, hole`, both 1-based as on screen; -1 if there is none. */
export function holeAt(row: number, hole: number): number {
  return HOLES.findIndex((h) => h.row === row && h.hole === hole)
}

/** "row 9, hole 5" -- how holes are named in labels and move notes. */
export function holeName(index: number): string {
  return `row ${HOLES[index].row}, hole ${HOLES[index].hole}`
}

/** Each side's home point: the ten holes of its triangle of the star. */
export const HOME: Readonly<Record<Side, readonly number[]>> = {
  bottom: HOLES.flatMap((h, i) => (h.r >= 5 ? [i] : [])),
  top: HOLES.flatMap((h, i) => (h.r <= -5 ? [i] : [])),
}

/** Each side races for the point opposite its home: the other side's home. */
export const TARGET: Readonly<Record<Side, readonly number[]>> = {
  bottom: HOME.top,
  top: HOME.bottom,
}

/** The four points that belong to nobody. */
export function isSidePoint(index: number): boolean {
  const { q, r } = HOLES[index]
  const s = -q - r
  return Math.abs(r) <= 4 && (Math.abs(q) > 4 || Math.abs(s) > 4)
}

export function other(side: Side): Side {
  return side === 'bottom' ? 'top' : 'bottom'
}

/** Rows still to travel to the far tip of `side`'s target. */
export function rowsToGo(index: number, side: Side): number {
  const { r } = HOLES[index]
  return side === 'bottom' ? r + 8 : 8 - r
}

/**
 * One move: a step (path of two holes) or a chain of jumps (one hole per
 * landing). The path is what a later animation would hop along; today it only
 * gives the jump count for the move note.
 */
export interface Move {
  readonly from: number
  readonly to: number
  readonly path: readonly number[]
  readonly jumps: number
}

export type Status =
  | { kind: 'in-progress' }
  /** `mover` differs from `winner` when a move completed the other target. */
  | { kind: 'won'; winner: Side; mover: Side }
  | { kind: 'draw' }

export interface Game {
  readonly pegs: readonly Hole[]
  readonly turn: Side
  /** Whoever won the toss. Kept so Play Again can start the same way. */
  readonly startingSide: Side
  readonly lastMove: Move | null
  /** The side that had no legal move after the last move, and passed. */
  readonly passed: Side | null
  readonly status: Status
}

function startingPegs(): Hole[] {
  const pegs = Array<Hole>(HOLE_COUNT).fill(null)
  for (const i of HOME.bottom) pegs[i] = 'bottom'
  for (const i of HOME.top) pegs[i] = 'top'
  return pegs
}

export function newGame(startingSide: Side = 'bottom'): Game {
  return {
    pegs: startingPegs(),
    turn: startingSide,
    startingSide,
    lastMove: null,
    passed: null,
    status: { kind: 'in-progress' },
  }
}

/**
 * Every legal move of the peg on `from`: a step to each empty neighbour, and
 * every landing of every chain of jumps. The jumps are a breadth-first search,
 * so each landing is offered once, by its shortest chain.
 *
 * The moving peg is lifted off the board for the search, so a chain may pass
 * back over its own starting hole -- but may never end there, which would let
 * a player pass by jumping round a loop.
 */
export function movesFrom(pegs: readonly Hole[], from: number): Move[] {
  if (pegs[from] === null) return []
  const moves: Move[] = []
  const offered = new Set<number>([from])

  for (const n of NEIGHBOURS[from]) {
    if (n >= 0 && pegs[n] === null) {
      moves.push({ from, to: n, path: [from, n], jumps: 0 })
      offered.add(n)
    }
  }

  const parent = new Map<number, number>([[from, -1]])
  const queue = [from]
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head]
    for (let d = 0; d < DIRECTIONS.length; d++) {
      const over = NEIGHBOURS[at][d]
      const land = BEYOND[at][d]
      if (over < 0 || land < 0 || over === from || pegs[over] === null) continue
      if (land === from || pegs[land] !== null || parent.has(land)) continue
      parent.set(land, at)
      queue.push(land)
      // A landing a step already reaches is offered once, as the step.
      if (offered.has(land)) continue
      offered.add(land)

      const path = [land]
      for (let c = at; c !== -1; c = parent.get(c)!) path.unshift(c)
      moves.push({ from, to: land, path, jumps: path.length - 1 })
    }
  }
  return moves
}

/** Every legal move for `side`, ignoring whose turn it is. */
export function movesFor(pegs: readonly Hole[], side: Side): Move[] {
  const moves: Move[] = []
  for (let i = 0; i < HOLE_COUNT; i++) {
    if (pegs[i] === side) moves.push(...movesFrom(pegs, i))
  }
  return moves
}

function hasMove(pegs: readonly Hole[], side: Side): boolean {
  for (let i = 0; i < HOLE_COUNT; i++) {
    if (pegs[i] === side && movesFrom(pegs, i).length > 0) return true
  }
  return false
}

/** The mover's legal moves; none once the game is over. */
export function legalMoves(game: Game): Move[] {
  if (game.status.kind !== 'in-progress') return []
  return movesFor(game.pegs, game.turn)
}

/**
 * The rule against blocking: a target counts as filled once every hole in it
 * holds a peg and at least one of them is `side`'s own. Pegs the opponent
 * never moved out count towards the total.
 */
export function targetFilled(pegs: readonly Hole[], side: Side): boolean {
  const target = TARGET[side]
  return (
    target.every((i) => pegs[i] !== null) &&
    target.some((i) => pegs[i] === side)
  )
}

/** How many of `side`'s own pegs stand in its target. */
export function pegsHome(pegs: readonly Hole[], side: Side): number {
  return TARGET[side].filter((i) => pegs[i] === side).length
}

/** The board with `move` made, with no questions asked. */
export function applyMove(pegs: readonly Hole[], move: Move): Hole[] {
  const next = [...pegs]
  next[move.to] = next[move.from]
  next[move.from] = null
  return next
}

/** The winner once `mover` has moved, checking the mover first. */
export function winnerAfter(pegs: readonly Hole[], mover: Side): Side | null {
  if (targetFilled(pegs, mover)) return mover
  if (targetFilled(pegs, other(mover))) return other(mover)
  return null
}

/**
 * Builds a game from a board, working out the result rather than trusting it.
 * Together with `play` this is the only way to make a `Game`, so a test
 * fixture can't claim a result its board doesn't support. With no last mover
 * to break the tie, the side *not* to move is checked first, as it would be
 * the one that just moved.
 */
export function gameOf(init: {
  pegs: readonly Hole[]
  turn: Side
  startingSide?: Side
  lastMove?: Move | null
}): Game {
  const base: Game = {
    pegs: [...init.pegs],
    turn: init.turn,
    startingSide: init.startingSide ?? init.turn,
    lastMove: init.lastMove ?? null,
    passed: null,
    status: { kind: 'in-progress' },
  }
  return settle(base, other(init.turn))
}

/** Decides the result and the next turn once `mover` has moved. */
function settle(game: Game, mover: Side): Game {
  const winner = winnerAfter(game.pegs, mover)
  if (winner) {
    return { ...game, turn: mover, status: { kind: 'won', winner, mover } }
  }
  const next = other(mover)
  if (hasMove(game.pegs, next)) return { ...game, turn: next }
  // The next side is stuck and passes. If the mover is stuck too, nobody can
  // ever move again and the game is drawn.
  if (hasMove(game.pegs, mover)) return { ...game, turn: mover, passed: next }
  return { ...game, turn: mover, passed: next, status: { kind: 'draw' } }
}

/**
 * Returns the game after the mover moves the peg on `from` to `to`, by the
 * step or jump chain that reaches it. Returns the *same* game reference if the
 * move is illegal -- not the mover's peg, no route there, or the game is over
 * -- so callers can detect a no-op without duplicating the guards.
 */
export function play(
  game: Game,
  move: { readonly from: number; readonly to: number },
): Game {
  if (game.status.kind !== 'in-progress') return game
  if (game.pegs[move.from] !== game.turn) return game
  const legal = movesFrom(game.pegs, move.from).find((m) => m.to === move.to)
  if (!legal) return game

  return settle(
    {
      ...game,
      pegs: applyMove(game.pegs, legal),
      lastMove: legal,
      passed: null,
    },
    game.turn,
  )
}
