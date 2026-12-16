/**
 * The rules of Reversi, per docs/reversi.html.
 *
 * Squares are numbered 0-63 in reading order: index = row * 8 + column, with
 * column 0 the a-file on the left and row 0 the doc's row "1" at the top. So
 * a1 is 0, h1 is 7 and h8 is 63, and the names match the standard notation.
 *
 * A `Game` is immutable and replaced whole by `play`. Passing is never a
 * move a player makes: `play` hands the turn straight back to the mover when
 * the other side has nothing to play, and records that pass on the new game
 * so the status line can announce it until the next disc is placed.
 */

export type Side = 'dark' | 'light'
export type Cell = Side | null

export const SIZE = 8
export const SQUARES = SIZE * SIZE

export const CORNERS: readonly number[] = [0, 7, 56, 63]

/** The eight directions as [row step, column step]. */
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
]

export interface Game {
  readonly board: readonly Cell[]
  /** Who moves next. Meaningless once the game is over. */
  readonly turn: Side
  /** The square the last disc went on, or `null` before the first move. */
  readonly lastMove: number | null
  /**
   * The side that had no legal move straight after the last disc was placed,
   * and so was skipped. Cleared by the next disc.
   */
  readonly passed: Side | null
}

export type EndReason = 'full' | 'wiped-out' | 'blocked'

export interface Counts {
  dark: number
  light: number
  empty: number
}

export type Status =
  | { kind: 'in-progress' }
  | {
      kind: 'over'
      reason: EndReason
      /** `null` on equal counts: a draw. */
      winner: Side | null
    }

export function other(side: Side): Side {
  return side === 'dark' ? 'light' : 'dark'
}

export function rowOf(square: number): number {
  return Math.floor(square / SIZE)
}

export function columnOf(square: number): number {
  return square % SIZE
}

/** "a1" for 0, "h8" for 63. */
export function squareName(square: number): string {
  return `${'abcdefgh'[columnOf(square)]}${rowOf(square) + 1}`
}

/** The inverse of `squareName`. Throws on anything that isn't a square. */
export function squareAt(name: string): number {
  const column = 'abcdefgh'.indexOf(name[0])
  const row = Number(name.slice(1)) - 1
  if (column < 0 || !(row >= 0 && row < SIZE) || name.length !== 2) {
    throw new Error(`Not a square: ${name}`)
  }
  return row * SIZE + column
}

/** Light on d4 and e5, Dark on d5 and e4; Dark moves first. */
export function startingBoard(): Cell[] {
  const board: Cell[] = Array<Cell>(SQUARES).fill(null)
  board[squareAt('d4')] = 'light'
  board[squareAt('e5')] = 'light'
  board[squareAt('d5')] = 'dark'
  board[squareAt('e4')] = 'dark'
  return board
}

export function newGame(): Game {
  return { board: startingBoard(), turn: 'dark', lastMove: null, passed: null }
}

/**
 * The discs a disc of `side` on `square` would flip: every unbroken line of
 * opposing discs, in all eight directions, that ends in one of `side`'s own.
 * Empty when the square is taken or flips nothing -- that is, not legal.
 */
export function flipsFor(
  board: readonly Cell[],
  square: number,
  side: Side,
): number[] {
  if (board[square] !== null) return []
  const opponent = other(side)
  const row = rowOf(square)
  const column = columnOf(square)
  const flips: number[] = []

  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = []
    let r = row + dr
    let c = column + dc
    while (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
      const here = board[r * SIZE + c]
      if (here === opponent) {
        line.push(r * SIZE + c)
      } else {
        // Our own disc closes the line; an empty square or the edge (the loop
        // ending) leaves it open, and an open line flips nothing.
        if (here === side) flips.push(...line)
        break
      }
      r += dr
      c += dc
    }
  }
  return flips
}

export function isLegal(
  board: readonly Cell[],
  square: number,
  side: Side,
): boolean {
  return flipsFor(board, square, side).length > 0
}

/** Every square `side` could play on, in reading order. */
export function legalSquares(board: readonly Cell[], side: Side): number[] {
  const squares: number[] = []
  for (let square = 0; square < SQUARES; square++) {
    if (isLegal(board, square, side)) squares.push(square)
  }
  return squares
}

export function hasLegalMove(board: readonly Cell[], side: Side): boolean {
  for (let square = 0; square < SQUARES; square++) {
    if (isLegal(board, square, side)) return true
  }
  return false
}

/** The squares the player to move may play; empty once the game is over. */
export function legalMoves(game: Game): number[] {
  return legalSquares(game.board, game.turn)
}

/**
 * The board after `side` places on `square`, or `null` if that isn't legal.
 * Only the discs the new one brackets flip; flipped discs set off nothing.
 */
export function placeDisc(
  board: readonly Cell[],
  square: number,
  side: Side,
): Cell[] | null {
  const flips = flipsFor(board, square, side)
  if (flips.length === 0) return null
  const next = [...board]
  next[square] = side
  for (const flipped of flips) next[flipped] = side
  return next
}

/**
 * Who moves on `board` after `mover` has just played: normally the other
 * side, but the mover again when the other side has no legal move. The
 * returned `passed` names the side skipped, if any.
 *
 * When neither side can move the game is over; the turn is then left with
 * the side that would have been next, which nothing reads.
 */
function settle(
  board: readonly Cell[],
  mover: Side,
): { turn: Side; passed: Side | null } {
  const next = other(mover)
  if (hasLegalMove(board, next)) return { turn: next, passed: null }
  if (hasLegalMove(board, mover)) return { turn: mover, passed: next }
  return { turn: next, passed: null }
}

/**
 * Place a disc for the side to move. Returns the same game, unchanged, for an
 * illegal or occupied square, or once the game is over -- so a stray click
 * does nothing and never uses up the turn.
 */
export function play(game: Game, square: number): Game {
  const board = placeDisc(game.board, square, game.turn)
  if (board === null) return game
  return { board, lastMove: square, ...settle(board, game.turn) }
}

/**
 * A game from an arbitrary board, for tests and the AI's own positions. If
 * `turn` has no legal move but the other side does, it passes straight away,
 * just as it would have in play.
 */
export function gameOf(
  board: readonly Cell[],
  turn: Side = 'dark',
  lastMove: number | null = null,
): Game {
  if (!hasLegalMove(board, turn) && hasLegalMove(board, other(turn))) {
    return { board: [...board], turn: other(turn), lastMove, passed: turn }
  }
  return { board: [...board], turn, lastMove, passed: null }
}

export function counts(board: readonly Cell[]): Counts {
  let dark = 0
  let light = 0
  for (const cell of board) {
    if (cell === 'dark') dark++
    else if (cell === 'light') light++
  }
  return { dark, light, empty: SQUARES - dark - light }
}

/**
 * Over as soon as neither side can move -- a full board, a side with no discs
 * left, or empty squares nobody can play on. Won on the plain disc count;
 * empty squares count for nobody.
 */
export function status(game: Game): Status {
  if (hasLegalMove(game.board, game.turn)) return { kind: 'in-progress' }
  if (hasLegalMove(game.board, other(game.turn))) return { kind: 'in-progress' }

  const { dark, light, empty } = counts(game.board)
  const reason: EndReason =
    empty === 0 ? 'full' : dark === 0 || light === 0 ? 'wiped-out' : 'blocked'
  const winner = dark > light ? 'dark' : light > dark ? 'light' : null
  return { kind: 'over', reason, winner }
}

/**
 * How many distinct move sequences of `depth` plies lead on from `game`, a
 * pass counting as a ply of its own, as the published counts do. A game that
 * ends early counts once. Only tests use this: a slip in the flipping rule
 * shows up as a count that is off.
 */
export function perft(game: Game, depth: number): number {
  if (depth === 0) return 1
  const moves = legalMoves(game)
  if (moves.length === 0) return 1 // over: nobody can move
  let total = 0
  for (const square of moves) {
    const next = play(game, square)
    // A pass is a ply on its own: step past it explicitly.
    total += next.passed
      ? depth === 1
        ? 1
        : perft(next, depth - 2)
      : perft(next, depth - 1)
  }
  return total
}
