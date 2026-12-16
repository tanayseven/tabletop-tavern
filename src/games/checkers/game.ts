/**
 * English draughts: an eight-by-eight board, twelve men a side, compulsory
 * captures that must be completed, and kings that move one square at a time.
 *
 * Squares are numbered `rank * 8 + file` from a1 (0) to h8 (63), the same
 * letters-and-numbers scheme the board's edges and screen-reader labels use.
 * a1 is a dark square, so a square is playable when `rank + file` is even.
 * Light starts on ranks 1-3 and moves up the numbers; Dark starts on ranks
 * 6-8 and moves down them. Which way up that is drawn is the component's
 * business, not the rules'.
 *
 * Named `game.ts` rather than `board.ts` for the same reason as Advanced Tic
 * Tac Toe's: the state is more than a board -- it carries the turn, the
 * forty-move draw count and the last move.
 */

export type Side = 'dark' | 'light'

export interface Piece {
  readonly side: Side
  readonly king: boolean
}

export type Square = Piece | null

/**
 * One complete move. `path` lists every landing square in order -- a plain
 * step has one, a multi-jump one per jump -- and `captures` the squares of the
 * pieces jumped, in the same order.
 */
export interface Move {
  readonly from: number
  readonly path: readonly number[]
  readonly captures: readonly number[]
}

export interface Game {
  readonly board: readonly Square[]
  readonly turn: Side
  /**
   * Moves played in a row without a capture or a crowning, counting both
   * sides. Eighty of them -- forty each -- is a draw.
   */
  readonly quietMoves: number
  readonly lastMove: { readonly from: number; readonly to: number } | null
}

export type EndReason = 'no-pieces' | 'no-moves'

export type Status =
  | { kind: 'in-progress' }
  | { kind: 'won'; winner: Side; reason: EndReason }
  | { kind: 'draw' }

export const SIZE = 8
export const SQUARE_COUNT = SIZE * SIZE
/** Forty moves each, counted together. */
export const DRAW_AFTER_QUIET_MOVES = 80

const FILES = 'abcdefgh'

export const DARK_MAN: Piece = { side: 'dark', king: false }
export const DARK_KING: Piece = { side: 'dark', king: true }
export const LIGHT_MAN: Piece = { side: 'light', king: false }
export const LIGHT_KING: Piece = { side: 'light', king: true }

export function other(side: Side): Side {
  return side === 'dark' ? 'light' : 'dark'
}

export function rankOf(square: number): number {
  return Math.floor(square / SIZE)
}

export function fileOf(square: number): number {
  return square % SIZE
}

export function squareAt(file: number, rank: number): number {
  return rank * SIZE + file
}

/** "c3", as the board's edges and screen readers name it. */
export function squareName(square: number): string {
  return `${FILES[fileOf(square)]}${rankOf(square) + 1}`
}

/** The inverse of `squareName`. Throws on anything that isn't a square. */
export function parseSquare(name: string): number {
  const file = FILES.indexOf(name[0])
  const rank = Number(name.slice(1)) - 1
  if (file < 0 || !Number.isInteger(rank) || rank < 0 || rank >= SIZE) {
    throw new Error(`Not a square: ${name}`)
  }
  return squareAt(file, rank)
}

/** Only the 32 dark squares are ever used. */
export function isPlayable(square: number): boolean {
  return (rankOf(square) + fileOf(square)) % 2 === 0
}

/** The rank a man of `side` is crowned on. */
export function crownRank(side: Side): number {
  return side === 'light' ? SIZE - 1 : 0
}

/** The rank a side's men start on nearest its own edge. */
export function homeRank(side: Side): number {
  return side === 'light' ? 0 : SIZE - 1
}

/** +1 for Light, which moves up the ranks; -1 for Dark. */
function forward(side: Side): number {
  return side === 'light' ? 1 : -1
}

// Diagonal neighbours, precomputed once. `STEP[s][d]` is the next square from
// `s` in direction `d`, and `JUMP[s][d]` the one beyond it; -1 off the board.
// Directions 0-1 go up the ranks, 2-3 down.
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, 1],
  [1, 1],
  [-1, -1],
  [1, -1],
]
const UP = [0, 1]
const DOWN = [2, 3]
const ALL = [0, 1, 2, 3]

function offset(square: number, df: number, dr: number, times: number) {
  const file = fileOf(square) + df * times
  const rank = rankOf(square) + dr * times
  if (file < 0 || file >= SIZE || rank < 0 || rank >= SIZE) return -1
  return squareAt(file, rank)
}

const STEP: readonly (readonly number[])[] = Array.from(
  { length: SQUARE_COUNT },
  (_, s) => DIRECTIONS.map(([df, dr]) => offset(s, df, dr, 1)),
)
const JUMP: readonly (readonly number[])[] = Array.from(
  { length: SQUARE_COUNT },
  (_, s) => DIRECTIONS.map(([df, dr]) => offset(s, df, dr, 2)),
)

function directionsFor(piece: Piece): readonly number[] {
  if (piece.king) return ALL
  return forward(piece.side) === 1 ? UP : DOWN
}

/** The square jumped over between two landing squares two steps apart. */
export function between(from: number, to: number): number {
  return squareAt(
    (fileOf(from) + fileOf(to)) / 2,
    (rankOf(from) + rankOf(to)) / 2,
  )
}

export function emptyBoard(): Square[] {
  return Array<Square>(SQUARE_COUNT).fill(null)
}

/** Twelve men a side on the dark squares of the three rows nearest it. */
export function startingBoard(): Square[] {
  const board = emptyBoard()
  for (let square = 0; square < SQUARE_COUNT; square++) {
    if (!isPlayable(square)) continue
    if (rankOf(square) < 3) board[square] = LIGHT_MAN
    else if (rankOf(square) >= SIZE - 3) board[square] = DARK_MAN
  }
  return board
}

/** Dark always moves first in English draughts. */
export function newGame(): Game {
  return { board: startingBoard(), turn: 'dark', quietMoves: 0, lastMove: null }
}

const PIECE_CODES: Record<string, Piece> = {
  d: DARK_MAN,
  D: DARK_KING,
  l: LIGHT_MAN,
  L: LIGHT_KING,
}

/**
 * Builds a position from eight rows of eight characters, rank 8 first, the way
 * a diagram is printed: `d`/`D` for a dark man/king, `l`/`L` for light, and
 * `.` for an empty square. For tests and fixtures; a piece on a light square
 * is rejected, because no legal game can put one there.
 */
export function fromDiagram(
  rows: readonly string[],
  turn: Side = 'dark',
  quietMoves = 0,
): Game {
  if (rows.length !== SIZE || rows.some((row) => row.length !== SIZE)) {
    throw new Error('A diagram is eight rows of eight squares')
  }
  const board = emptyBoard()
  rows.forEach((row, index) => {
    const rank = SIZE - 1 - index
    ;[...row].forEach((code, file) => {
      if (code === '.') return
      const piece = PIECE_CODES[code]
      const square = squareAt(file, rank)
      if (!piece) throw new Error(`Unknown piece "${code}"`)
      if (!isPlayable(square)) {
        throw new Error(`${squareName(square)} is a light square`)
      }
      board[square] = piece
    })
  })
  return { board, turn, quietMoves, lastMove: null }
}

/**
 * Every complete capture chain the piece on `from` can make. Each chain runs
 * until no further jump is possible, or until a man lands on its crowning row
 * -- crowning ends the move even if a king could jump on.
 *
 * Jumped pieces stay on the board until the chain is over, so they can neither
 * be jumped again nor landed on. The starting square, though, is vacated, so a
 * king's chain may loop back through it.
 */
function capturesFrom(board: readonly Square[], from: number): Move[] {
  const piece = board[from]
  if (!piece) return []
  const out: Move[] = []
  const dirs = directionsFor(piece)

  const extend = (at: number, path: number[], captures: number[]) => {
    let extended = false
    for (const d of dirs) {
      const over = STEP[at][d]
      const land = JUMP[at][d]
      if (land < 0) continue
      const victim = board[over]
      if (!victim || victim.side === piece.side) continue
      if (captures.includes(over)) continue
      if (land !== from && board[land] !== null) continue

      extended = true
      const nextPath = [...path, land]
      const nextCaptures = [...captures, over]
      if (!piece.king && rankOf(land) === crownRank(piece.side)) {
        out.push({ from, path: nextPath, captures: nextCaptures })
      } else {
        extend(land, nextPath, nextCaptures)
      }
    }
    if (!extended && path.length > 0) out.push({ from, path, captures })
  }

  extend(from, [], [])
  return out
}

function stepsFrom(board: readonly Square[], from: number): Move[] {
  const piece = board[from]
  if (!piece) return []
  const out: Move[] = []
  for (const d of directionsFor(piece)) {
    const to = STEP[from][d]
    if (to >= 0 && board[to] === null) {
      out.push({ from, path: [to], captures: [] })
    }
  }
  return out
}

/**
 * Every legal move for the side to move. If any capture is available only
 * captures are returned -- capturing is compulsory -- but the player may pick
 * any of them, not just the longest.
 */
export function legalMoves(game: Game): Move[] {
  const captures: Move[] = []
  for (let square = 0; square < SQUARE_COUNT; square++) {
    if (game.board[square]?.side === game.turn) {
      captures.push(...capturesFrom(game.board, square))
    }
  }
  if (captures.length > 0) return captures

  const steps: Move[] = []
  for (let square = 0; square < SQUARE_COUNT; square++) {
    if (game.board[square]?.side === game.turn) {
      steps.push(...stepsFrom(game.board, square))
    }
  }
  return steps
}

/** True when the side to move is obliged to capture. */
export function mustCapture(game: Game): boolean {
  const moves = legalMoves(game)
  return moves.length > 0 && moves[0].captures.length > 0
}

export function movesFrom(game: Game, from: number): Move[] {
  return legalMoves(game).filter((move) => move.from === from)
}

/** The landing square a move ends on. */
export function destination(move: Move): number {
  return move.path[move.path.length - 1]
}

/** Would this move crown the man making it? */
export function crowns(game: Game, move: Move): boolean {
  const piece = game.board[move.from]
  return (
    piece !== null &&
    !piece.king &&
    rankOf(destination(move)) === crownRank(piece.side)
  )
}

function sameMove(a: Move, b: Move): boolean {
  return (
    a.from === b.from &&
    a.path.length === b.path.length &&
    a.path.every((square, index) => square === b.path[index])
  )
}

/**
 * Plays `move` and returns the next position, or the same `game` unchanged if
 * the move is not legal -- including when the game is already over. Callers
 * may compare by reference to tell the two apart.
 *
 * A move is matched on its start and landing squares alone: in English
 * draughts each jump's landing square fixes the piece it jumped, so the path
 * identifies a move completely.
 */
export function play(game: Game, move: Move): Game {
  if (status(game).kind !== 'in-progress') return game
  const legal = legalMoves(game).find((m) => sameMove(m, move))
  if (!legal) return game
  return apply(game, legal)
}

/**
 * Plays a move already known to be legal, skipping the check. For the
 * computer's search, which only ever plays moves `legalMoves` handed it.
 */
export function apply(game: Game, move: Move): Game {
  const board = [...game.board]
  const piece = board[move.from] as Piece
  const to = destination(move)
  const crowned = crowns(game, move)

  board[move.from] = null
  for (const square of move.captures) board[square] = null
  board[to] = crowned ? { side: piece.side, king: true } : piece

  return {
    board,
    turn: other(game.turn),
    quietMoves: move.captures.length > 0 || crowned ? 0 : game.quietMoves + 1,
    lastMove: { from: move.from, to },
  }
}

export function countPieces(game: Game, side: Side): number {
  return game.board.filter((square) => square?.side === side).length
}

/**
 * The result. Checked in the order the rules give it: a side with no pieces,
 * or none that can move, has lost; only then can the forty-move count draw
 * the game. (A quiet move never removes a piece, so the only overlap is a
 * blocking move landing on the eightieth -- and a win on the board stands.)
 */
export function status(game: Game): Status {
  const winner = other(game.turn)
  if (countPieces(game, game.turn) === 0) {
    return { kind: 'won', winner, reason: 'no-pieces' }
  }
  if (legalMoves(game).length === 0) {
    return { kind: 'won', winner, reason: 'no-moves' }
  }
  if (game.quietMoves >= DRAW_AFTER_QUIET_MOVES) return { kind: 'draw' }
  return { kind: 'in-progress' }
}

/**
 * Where a move in progress can land next, for playing a multi-jump one landing
 * at a time: the distinct next squares among `moves` that start on `from` and
 * have already landed on `landed`, in order.
 */
export function nextLandings(
  moves: readonly Move[],
  from: number,
  landed: readonly number[],
): number[] {
  const out = new Set<number>()
  for (const move of moves) {
    if (move.from !== from || move.path.length <= landed.length) continue
    if (landed.every((square, index) => move.path[index] === square)) {
      out.add(move.path[landed.length])
    }
  }
  return [...out]
}

/**
 * The complete move whose landings are exactly `landed`, if the chain has
 * finished; `null` while more jumps are still required.
 */
export function completedMove(
  moves: readonly Move[],
  from: number,
  landed: readonly number[],
): Move | null {
  return (
    moves.find(
      (move) =>
        move.from === from &&
        move.path.length === landed.length &&
        landed.every((square, index) => move.path[index] === square),
    ) ?? null
  )
}
