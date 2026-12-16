/**
 * The rules of Xiangqi, as pure functions over immutable values.
 *
 * Named `game.ts` rather than `board.ts` for the same reason as Advanced Tic
 * Tac Toe's: the board is only part of the state. The no-capture count and the
 * record of earlier positions -- and whether each move in it gave check --
 * decide when the game ends, and none of them can be read off the points.
 *
 * Points are numbered 0..89 as `row * 9 + column`. Column 0 is the a-file, on
 * Red's left; row 0 is Red's back row, so a1 is 0, i1 is 8 and i10 is 89.
 */

export type Side = 'red' | 'black'
export type PieceType =
  | 'general'
  | 'advisor'
  | 'elephant'
  | 'horse'
  | 'chariot'
  | 'cannon'
  | 'soldier'

export interface Piece {
  readonly side: Side
  readonly type: PieceType
}

export type Point = Piece | null

export interface Move {
  from: number
  to: number
}

/** One position in the game's record, and how the move into it was played. */
export interface HistoryEntry {
  /** The pieces and the side to move; equal keys are the same position. */
  key: string
  /** Did the move into this position give check? */
  check: boolean
  /** Who made that move; `null` for the position the game started from. */
  mover: Side | null
}

export type WinReason = 'checkmate' | 'no-moves' | 'perpetual'
export type DrawReason = 'repetition' | 'sixty-move' | 'no-attackers'

export type Status =
  | { kind: 'in-progress'; check: boolean }
  | { kind: 'won'; winner: Side; reason: WinReason }
  | { kind: 'draw'; reason: DrawReason }

export interface Game {
  readonly board: readonly Point[]
  readonly turn: Side
  /** Moves (by either side) since the last capture. 120 is sixty each. */
  readonly quiet: number
  readonly history: readonly HistoryEntry[]
  readonly lastMove: Move | null
  /** Worked out once, when the position is made, rather than on every read. */
  readonly status: Status
}

export const COLUMNS = 9
export const ROWS = 10
export const POINTS = COLUMNS * ROWS

/** Sixty moves each, counted in single moves. */
export const QUIET_LIMIT = 120

const FILES = 'abcdefghi'

export const columnOf = (point: number) => point % COLUMNS
export const rowOf = (point: number) => Math.floor(point / COLUMNS)

export function other(side: Side): Side {
  return side === 'red' ? 'black' : 'red'
}

/** "e1" for point 4. */
export function pointName(point: number): string {
  return FILES[columnOf(point)] + (rowOf(point) + 1)
}

/** 4 for "e1". Throws on anything else, since only tests and fixtures call it. */
export function pointAt(name: string): number {
  const column = FILES.indexOf(name[0])
  const row = Number(name.slice(1)) - 1
  if (column < 0 || !Number.isInteger(row) || row < 0 || row >= ROWS) {
    throw new Error(`Not a point: ${name}`)
  }
  return row * COLUMNS + column
}

// ---- Pieces and letters ----

/**
 * The letters the doc gives each piece: capitals for Red, small for Black.
 * They double as the notation for fixtures and as the position key.
 */
const LETTER: Record<PieceType, string> = {
  general: 'G',
  advisor: 'A',
  elephant: 'E',
  horse: 'H',
  chariot: 'R',
  cannon: 'C',
  soldier: 'S',
}

const PIECES = new Map<string, Piece>()
for (const side of ['red', 'black'] as const) {
  for (const type of Object.keys(LETTER) as PieceType[]) {
    const piece = Object.freeze({ side, type })
    PIECES.set(letterOf(piece), piece)
  }
}

/** The one shared piece value for each side and type. */
export function pieceOf(side: Side, type: PieceType): Piece {
  return PIECES.get(letterOf({ side, type }))!
}

export function letterOf(piece: Piece): string {
  const letter = LETTER[piece.type]
  return piece.side === 'red' ? letter : letter.toLowerCase()
}

function pieceFromLetter(letter: string): Piece {
  const piece = PIECES.get(letter)
  if (!piece) throw new Error(`Not a piece: ${letter}`)
  return piece
}

// ---- Geometry ----

const ORTHOGONAL: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

const DIAGONAL: readonly [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

/** The horse's eight landings, as [columns, rows]. */
const HORSE: readonly [number, number][] = [
  [1, 2],
  [-1, 2],
  [1, -2],
  [-1, -2],
  [2, 1],
  [2, -1],
  [-2, 1],
  [-2, -1],
]

function onBoard(column: number, row: number): boolean {
  return column >= 0 && column < COLUMNS && row >= 0 && row < ROWS
}

/** Columns d to f of the side's first three rows. */
export function inPalace(side: Side, column: number, row: number): boolean {
  if (column < 3 || column > 5) return false
  return side === 'red' ? row <= 2 : row >= 7
}

/** Rows 1 to 5 are Red's half, 6 to 10 Black's. */
export function inOwnHalf(side: Side, row: number): boolean {
  return side === 'red' ? row <= 4 : row >= 5
}

const forward = (side: Side) => (side === 'red' ? 1 : -1)

// ---- Setting up ----

/** The standard start, as rows from Red's back row up, a-file first. */
const START_ROWS = [
  'RHEAGAEHR',
  '.........',
  '.C.....C.',
  'S.S.S.S.S',
  '.........',
  '.........',
  's.s.s.s.s',
  '.c.....c.',
  '.........',
  'rheagaehr',
]

function startBoard(): Point[] {
  const board: Point[] = []
  for (const row of START_ROWS) {
    for (const letter of row) {
      board.push(letter === '.' ? null : pieceFromLetter(letter))
    }
  }
  return board
}

/** The position key: one character per point, then the side to move. */
export function positionKey(board: readonly Point[], turn: Side): string {
  let key = ''
  for (const point of board) key += point ? letterOf(point) : '.'
  return key + (turn === 'red' ? 'r' : 'b')
}

function makeGame(fields: Omit<Game, 'status'>): Game {
  return { ...fields, status: judge(fields) }
}

export function newGame(): Game {
  const board = startBoard()
  return makeGame({
    board,
    turn: 'red',
    quiet: 0,
    history: [{ key: positionKey(board, 'red'), check: false, mover: null }],
    lastMove: null,
  })
}

/**
 * A game from a sparse layout such as `{ e1: 'G', e10: 'g' }` -- the letters
 * the doc uses, capitals for Red. For tests and fixtures: it does not check
 * that the position could arise in play.
 */
export function gameFrom(
  layout: Record<string, string>,
  turn: Side = 'red',
  quiet = 0,
): Game {
  const board: Point[] = Array<Point>(POINTS).fill(null)
  for (const [name, letter] of Object.entries(layout)) {
    board[pointAt(name)] = pieceFromLetter(letter)
  }
  return makeGame({
    board,
    turn,
    quiet,
    history: [{ key: positionKey(board, turn), check: false, mover: null }],
    lastMove: null,
  })
}

// ---- Moves ----

/**
 * Every move for `side` that obeys its piece's own rule, ignoring whether it
 * leaves its general in check or facing the other general.
 */
export function pseudoLegalMoves(
  board: readonly Point[],
  side: Side,
  capturesOnly = false,
): Move[] {
  const moves: Move[] = []
  for (let from = 0; from < POINTS; from++) {
    const piece = board[from]
    if (!piece || piece.side !== side) continue
    const column = columnOf(from)
    const row = rowOf(from)

    const add = (c: number, r: number) => {
      if (!onBoard(c, r)) return
      const to = r * COLUMNS + c
      const target = board[to]
      if (target ? target.side === side : capturesOnly) return
      moves.push({ from, to })
    }

    switch (piece.type) {
      case 'general':
        for (const [dc, dr] of ORTHOGONAL) {
          if (inPalace(side, column + dc, row + dr)) add(column + dc, row + dr)
        }
        break
      case 'advisor':
        for (const [dc, dr] of DIAGONAL) {
          if (inPalace(side, column + dc, row + dr)) add(column + dc, row + dr)
        }
        break
      case 'elephant':
        for (const [dc, dr] of DIAGONAL) {
          const c = column + 2 * dc
          const r = row + 2 * dr
          if (!onBoard(c, r) || !inOwnHalf(side, r)) continue
          // The elephant's eye: the point it would have to pass over.
          if (board[(row + dr) * COLUMNS + column + dc]) continue
          add(c, r)
        }
        break
      case 'horse':
        for (const [dc, dr] of HORSE) {
          if (!onBoard(column + dc, row + dr)) continue
          // The leg: one point straight towards the long side of the L.
          const legC = column + (Math.abs(dc) === 2 ? Math.sign(dc) : 0)
          const legR = row + (Math.abs(dr) === 2 ? Math.sign(dr) : 0)
          if (board[legR * COLUMNS + legC]) continue
          add(column + dc, row + dr)
        }
        break
      case 'chariot':
      case 'cannon':
        for (const [dc, dr] of ORTHOGONAL) {
          let c = column + dc
          let r = row + dr
          let screened = false
          while (onBoard(c, r)) {
            const to = r * COLUMNS + c
            const target = board[to]
            if (!screened) {
              if (!target) {
                if (!capturesOnly) moves.push({ from, to })
              } else if (piece.type === 'chariot') {
                if (target.side !== side) moves.push({ from, to })
                break
              } else {
                screened = true
              }
            } else if (target) {
              if (target.side !== side) moves.push({ from, to })
              break
            }
            c += dc
            r += dr
          }
        }
        break
      case 'soldier':
        add(column, row + forward(side))
        if (!inOwnHalf(side, row)) {
          add(column - 1, row)
          add(column + 1, row)
        }
        break
    }
  }
  return moves
}

export function generalPoint(board: readonly Point[], side: Side): number {
  for (let point = 0; point < POINTS; point++) {
    const piece = board[point]
    if (piece && piece.side === side && piece.type === 'general') return point
  }
  return -1
}

function is(point: Point, side: Side, type: PieceType): boolean {
  return point !== null && point.side === side && point.type === type
}

/**
 * Does `by` attack `point`? The enemy general counts as attacking along an
 * open column, which is how the rule that the generals may not face each
 * other falls out of the ordinary check test.
 */
export function isAttacked(
  board: readonly Point[],
  point: number,
  by: Side,
): boolean {
  if (point < 0) return true
  const column = columnOf(point)
  const row = rowOf(point)

  // Lines: a chariot (or general, up and down) at the first piece, a cannon
  // at the second.
  for (const [dc, dr] of ORTHOGONAL) {
    let c = column + dc
    let r = row + dr
    let screened = false
    while (onBoard(c, r)) {
      const target = board[r * COLUMNS + c]
      if (target) {
        if (!screened) {
          if (
            target.side === by &&
            (target.type === 'chariot' ||
              (target.type === 'general' && dc === 0))
          ) {
            return true
          }
          screened = true
        } else {
          if (is(target, by, 'cannon')) return true
          break
        }
      }
      c += dc
      r += dr
    }
  }

  // Horses: walk each landing backwards to find where an attacker would
  // stand, then check that horse's own leg.
  for (const [dc, dr] of HORSE) {
    const hc = column - dc
    const hr = row - dr
    if (!onBoard(hc, hr) || !is(board[hr * COLUMNS + hc], by, 'horse')) {
      continue
    }
    const legC = hc + (Math.abs(dc) === 2 ? Math.sign(dc) : 0)
    const legR = hr + (Math.abs(dr) === 2 ? Math.sign(dr) : 0)
    if (!board[legR * COLUMNS + legC]) return true
  }

  // Soldiers: from behind, or from beside once they have crossed.
  const behind = row - forward(by)
  if (
    onBoard(column, behind) &&
    is(board[behind * COLUMNS + column], by, 'soldier')
  ) {
    return true
  }
  if (!inOwnHalf(by, row)) {
    for (const dc of [-1, 1]) {
      if (
        onBoard(column + dc, row) &&
        is(board[row * COLUMNS + column + dc], by, 'soldier')
      ) {
        return true
      }
    }
  }
  return false
}

export function inCheck(board: readonly Point[], side: Side): boolean {
  return isAttacked(board, generalPoint(board, side), other(side))
}

/**
 * The board after `move`, with no bookkeeping. Exported for the computer's
 * search, which walks boards without the history `play` keeps.
 */
export function applyMove(board: readonly Point[], move: Move): Point[] {
  const next = board.slice()
  next[move.to] = next[move.from]
  next[move.from] = null
  return next
}

/** Every legal move for `side` on a bare board. */
export function boardMoves(board: readonly Point[], side: Side): Move[] {
  return pseudoLegalMoves(board, side).filter(
    (move) => !inCheck(applyMove(board, move), side),
  )
}

export function legalMoves(game: Game): Move[] {
  return boardMoves(game.board, game.turn)
}

/** Legal destinations for the piece on `point`. */
export function destinations(game: Game, point: number): number[] {
  return legalMoves(game)
    .filter((move) => move.from === point)
    .map((move) => move.to)
}

export function isLegal(game: Game, move: Move): boolean {
  return legalMoves(game).some((m) => m.from === move.from && m.to === move.to)
}

/** Chariots, horses, cannons and soldiers: the pieces that can cross. */
const ATTACKERS: ReadonlySet<PieceType> = new Set([
  'chariot',
  'horse',
  'cannon',
  'soldier',
])

function hasAttackers(board: readonly Point[]): boolean {
  return board.some((point) => point !== null && ATTACKERS.has(point.type))
}

/**
 * How the game stands. The order is the doc's: checkmate or no legal move
 * first, then repetition, then the sixty-move limit, then the attackers rule.
 */
function judge(game: Omit<Game, 'status'>): Status {
  const check = inCheck(game.board, game.turn)
  if (boardMoves(game.board, game.turn).length === 0) {
    return {
      kind: 'won',
      winner: other(game.turn),
      reason: check ? 'checkmate' : 'no-moves',
    }
  }

  const { history } = game
  const key = history[history.length - 1].key
  const seen: number[] = []
  history.forEach((entry, index) => {
    if (entry.key === key) seen.push(index)
  })
  if (seen.length >= 3) {
    // Every move since the position's first appearance.
    const cycle = history.slice(seen[0] + 1)
    const perpetual = (side: Side) => {
      const own = cycle.filter((entry) => entry.mover === side)
      return own.length > 0 && own.every((entry) => entry.check)
    }
    const red = perpetual('red')
    const black = perpetual('black')
    if (red !== black) {
      return { kind: 'won', winner: red ? 'black' : 'red', reason: 'perpetual' }
    }
    return { kind: 'draw', reason: 'repetition' }
  }

  if (game.quiet >= QUIET_LIMIT) return { kind: 'draw', reason: 'sixty-move' }
  if (!hasAttackers(game.board)) return { kind: 'draw', reason: 'no-attackers' }
  return { kind: 'in-progress', check }
}

/**
 * The game after `move`. An illegal move, or any move once the game is over,
 * hands back the same game unchanged.
 */
export function play(game: Game, move: Move): Game {
  if (game.status.kind !== 'in-progress' || !isLegal(game, move)) return game
  const captured = game.board[move.to] !== null
  const board = applyMove(game.board, move)
  const turn = other(game.turn)
  return makeGame({
    board,
    turn,
    quiet: captured ? 0 : game.quiet + 1,
    history: [
      ...game.history,
      {
        key: positionKey(board, turn),
        check: inCheck(board, turn),
        mover: game.turn,
      },
    ],
    lastMove: { from: move.from, to: move.to },
  })
}

export function isCapture(game: Game, move: Move): boolean {
  return game.board[move.to] !== null
}
