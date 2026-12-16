/**
 * The rules of chess, as pure functions over immutable values.
 *
 * Named `game.ts` rather than `board.ts` for the same reason as Advanced Tic
 * Tac Toe's: the board is only part of the state. Castling rights, the en
 * passant chance, the fifty-move count and the record of repeated positions
 * all decide which moves are legal or when the game ends, and none of them can
 * be read off the squares.
 *
 * Squares are numbered 0..63 as `rank * 8 + file`, so a1 is 0, h1 is 7 and h8
 * is 63. Rank 0 is Light's back row.
 */

export type Side = 'light' | 'dark'
export type PieceType = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn'
export type PromotionPiece = 'queen' | 'rook' | 'bishop' | 'knight'

export interface Piece {
  readonly side: Side
  readonly type: PieceType
}

export type Square = Piece | null

export interface Move {
  readonly from: number
  readonly to: number
  /** Required exactly when a pawn reaches the far row. */
  readonly promotion?: PromotionPiece
}

export interface Castling {
  readonly lightKing: boolean
  readonly lightQueen: boolean
  readonly darkKing: boolean
  readonly darkQueen: boolean
}

/** Everything that decides which moves are legal right now. */
export interface Position {
  readonly board: readonly Square[]
  readonly turn: Side
  /** What castling is still possible *in principle*: king and rook unmoved. */
  readonly castling: Castling
  /** The square a pawn just skipped, for the very next move only. */
  readonly enPassant: number | null
  /** Half-moves since the last capture or pawn move. */
  readonly halfmoves: number
}

export interface Game {
  readonly position: Position
  /**
   * Repetition keys of every position since the last capture or pawn move,
   * the current one included. Nothing before such a move can recur, so the
   * list is cut there rather than growing for the whole game.
   */
  readonly history: readonly string[]
  readonly lastMove: Move | null
}

export type DrawReason = 'stalemate' | 'repetition' | 'fifty-move' | 'material'

export type Status =
  | { kind: 'in-progress'; check: boolean }
  | { kind: 'checkmate'; winner: Side }
  | { kind: 'draw'; reason: DrawReason }

export const PROMOTION_PIECES: readonly PromotionPiece[] = [
  'queen',
  'rook',
  'bishop',
  'knight',
]

export function other(side: Side): Side {
  return side === 'light' ? 'dark' : 'light'
}

export const fileOf = (square: number) => square & 7
export const rankOf = (square: number) => square >> 3

const FILES = 'abcdefgh'

/** "e4" for square 28. */
export function squareName(square: number): string {
  return `${FILES[fileOf(square)]}${rankOf(square) + 1}`
}

/** 28 for "e4". Throws on anything else, since only tests and fixtures call it. */
export function squareAt(name: string): number {
  const file = FILES.indexOf(name[0])
  const rank = Number(name[1]) - 1
  if (name.length !== 2 || file < 0 || !(rank >= 0 && rank < 8)) {
    throw new Error(`Not a square: ${name}`)
  }
  return rank * 8 + file
}

/** Light squares are the ones where file and rank differ in parity: h1, a8. */
export function isLightSquare(square: number): boolean {
  return (fileOf(square) + rankOf(square)) % 2 === 1
}

// ---------------------------------------------------------------------------
// Pieces. One frozen object per kind, so boards share them and comparing two
// squares is a reference check.

const PIECES: Record<Side, Record<PieceType, Piece>> = {
  light: makeSet('light'),
  dark: makeSet('dark'),
}

function makeSet(side: Side): Record<PieceType, Piece> {
  const types: PieceType[] = [
    'king',
    'queen',
    'rook',
    'bishop',
    'knight',
    'pawn',
  ]
  return Object.fromEntries(
    types.map((type) => [type, Object.freeze({ side, type })]),
  ) as Record<PieceType, Piece>
}

export function pieceOf(side: Side, type: PieceType): Piece {
  return PIECES[side][type]
}

// ---------------------------------------------------------------------------
// Positions in the standard text form (FEN). The game never offers loading a
// position; this exists so tests and the computer's tests can set one up
// without playing their way into it.

const FEN_LETTERS: Record<PieceType, string> = {
  king: 'k',
  queen: 'q',
  rook: 'r',
  bishop: 'b',
  knight: 'n',
  pawn: 'p',
}

const FEN_TYPES = Object.fromEntries(
  Object.entries(FEN_LETTERS).map(([type, letter]) => [letter, type]),
) as Record<string, PieceType>

export const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export function positionFromFen(fen: string): Position {
  const [placement, turn, castling, ep, halfmoves] = fen.trim().split(/\s+/)
  const board: Square[] = Array<Square>(64).fill(null)
  const rows = placement.split('/')
  if (rows.length !== 8) throw new Error(`Bad FEN: ${fen}`)
  rows.forEach((row, index) => {
    const rank = 7 - index
    let file = 0
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch)
      } else {
        const type = FEN_TYPES[ch.toLowerCase()]
        if (!type) throw new Error(`Bad FEN piece: ${ch}`)
        board[rank * 8 + file] = pieceOf(
          ch === ch.toUpperCase() ? 'light' : 'dark',
          type,
        )
        file++
      }
    }
    if (file !== 8) throw new Error(`Bad FEN row: ${row}`)
  })
  const rights = castling ?? '-'
  return {
    board,
    turn: turn === 'b' ? 'dark' : 'light',
    castling: {
      lightKing: rights.includes('K'),
      lightQueen: rights.includes('Q'),
      darkKing: rights.includes('k'),
      darkQueen: rights.includes('q'),
    },
    enPassant: ep && ep !== '-' ? squareAt(ep) : null,
    halfmoves: halfmoves ? Number(halfmoves) : 0,
  }
}

export function gameFromFen(fen: string): Game {
  const position = positionFromFen(fen)
  return { position, history: [repetitionKey(position)], lastMove: null }
}

export function newGame(): Game {
  return gameFromFen(START_FEN)
}

// ---------------------------------------------------------------------------
// Attacks.

const KNIGHT_STEPS: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
]
const KING_STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
]
const ROOK_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const BISHOP_DIRS: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

/** The square `df` files and `dr` ranks from `square`, or -1 off the board. */
function step(square: number, df: number, dr: number): number {
  const f = fileOf(square) + df
  const r = rankOf(square) + dr
  return f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f
}

/** Does any piece of `by` attack `square`? Pins don't matter for this. */
export function isAttacked(
  board: readonly Square[],
  square: number,
  by: Side,
): boolean {
  // A pawn of `by` attacks diagonally forward, so look diagonally *back* from
  // the target for one.
  const back = by === 'light' ? -1 : 1
  for (const df of [-1, 1]) {
    const from = step(square, df, back)
    const p = from >= 0 ? board[from] : null
    if (p && p.side === by && p.type === 'pawn') return true
  }
  for (const [df, dr] of KNIGHT_STEPS) {
    const from = step(square, df, dr)
    const p = from >= 0 ? board[from] : null
    if (p && p.side === by && p.type === 'knight') return true
  }
  for (const [df, dr] of KING_STEPS) {
    const from = step(square, df, dr)
    const p = from >= 0 ? board[from] : null
    if (p && p.side === by && p.type === 'king') return true
  }
  if (slides(board, square, by, ROOK_DIRS, 'rook')) return true
  return slides(board, square, by, BISHOP_DIRS, 'bishop')
}

function slides(
  board: readonly Square[],
  square: number,
  by: Side,
  dirs: readonly (readonly [number, number])[],
  type: 'rook' | 'bishop',
): boolean {
  for (const [df, dr] of dirs) {
    let at = step(square, df, dr)
    while (at >= 0) {
      const p = board[at]
      if (p) {
        if (p.side === by && (p.type === type || p.type === 'queen')) {
          return true
        }
        break
      }
      at = step(at, df, dr)
    }
  }
  return false
}

export function kingSquare(board: readonly Square[], side: Side): number {
  const king = PIECES[side].king
  return board.indexOf(king)
}

export function inCheck(position: Position, side = position.turn): boolean {
  const king = kingSquare(position.board, side)
  return king >= 0 && isAttacked(position.board, king, other(side))
}

// ---------------------------------------------------------------------------
// Move generation.

function pushPawnMove(moves: Move[], from: number, to: number, side: Side) {
  const lastRank = side === 'light' ? 7 : 0
  if (rankOf(to) === lastRank) {
    for (const promotion of PROMOTION_PIECES) {
      moves.push({ from, to, promotion })
    }
  } else {
    moves.push({ from, to })
  }
}

/** Every move by the side to move, ignoring whether it leaves its king hit. */
function pseudoLegalMoves(position: Position): Move[] {
  const { board, turn } = position
  const moves: Move[] = []
  const them = other(turn)

  for (let from = 0; from < 64; from++) {
    const piece = board[from]
    if (!piece || piece.side !== turn) continue

    switch (piece.type) {
      case 'pawn': {
        const dir = turn === 'light' ? 1 : -1
        const startRank = turn === 'light' ? 1 : 6
        const one = step(from, 0, dir)
        if (one >= 0 && !board[one]) {
          pushPawnMove(moves, from, one, turn)
          const two = step(from, 0, 2 * dir)
          if (rankOf(from) === startRank && !board[two]) {
            moves.push({ from, to: two })
          }
        }
        for (const df of [-1, 1]) {
          const to = step(from, df, dir)
          if (to < 0) continue
          const target = board[to]
          if (target && target.side === them) {
            pushPawnMove(moves, from, to, turn)
          } else if (to === position.enPassant) {
            moves.push({ from, to })
          }
        }
        break
      }
      case 'knight':
      case 'king': {
        const steps = piece.type === 'knight' ? KNIGHT_STEPS : KING_STEPS
        for (const [df, dr] of steps) {
          const to = step(from, df, dr)
          if (to < 0) continue
          const target = board[to]
          if (!target || target.side === them) moves.push({ from, to })
        }
        if (piece.type === 'king') castlingMoves(position, from, moves)
        break
      }
      default: {
        const dirs =
          piece.type === 'rook'
            ? ROOK_DIRS
            : piece.type === 'bishop'
              ? BISHOP_DIRS
              : [...ROOK_DIRS, ...BISHOP_DIRS]
        for (const [df, dr] of dirs) {
          let to = step(from, df, dr)
          while (to >= 0) {
            const target = board[to]
            if (target) {
              if (target.side === them) moves.push({ from, to })
              break
            }
            moves.push({ from, to })
            to = step(to, df, dr)
          }
        }
      }
    }
  }
  return moves
}

/**
 * Castling, with every condition except "does not land in check", which the
 * general legality filter covers. The rook may be attacked, and on the long
 * side so may the square beside it, since the king never crosses either.
 */
function castlingMoves(position: Position, from: number, moves: Move[]) {
  const { board, turn, castling } = position
  const home = turn === 'light' ? 4 : 60
  if (from !== home) return
  const them = other(turn)
  if (isAttacked(board, home, them)) return

  const kingSide = turn === 'light' ? castling.lightKing : castling.darkKing
  const queenSide = turn === 'light' ? castling.lightQueen : castling.darkQueen
  const rook = PIECES[turn].rook

  if (
    kingSide &&
    board[home + 3] === rook &&
    !board[home + 1] &&
    !board[home + 2] &&
    !isAttacked(board, home + 1, them)
  ) {
    moves.push({ from, to: home + 2 })
  }
  if (
    queenSide &&
    board[home - 4] === rook &&
    !board[home - 1] &&
    !board[home - 2] &&
    !board[home - 3] &&
    !isAttacked(board, home - 1, them)
  ) {
    moves.push({ from, to: home - 2 })
  }
}

/** Castling rights lost when a piece leaves, or is captured on, `square`. */
function stripRights(castling: Castling, square: number): Castling {
  switch (square) {
    case 4:
      return { ...castling, lightKing: false, lightQueen: false }
    case 60:
      return { ...castling, darkKing: false, darkQueen: false }
    case 0:
      return { ...castling, lightQueen: false }
    case 7:
      return { ...castling, lightKing: false }
    case 56:
      return { ...castling, darkQueen: false }
    case 63:
      return { ...castling, darkKing: false }
    default:
      return castling
  }
}

/**
 * The position after `move`, which must come from `pseudoLegalMoves` or
 * `legalMoves`. Exported for the computer's search, which walks positions
 * without the repetition bookkeeping `play` does.
 */
export function applyMove(position: Position, move: Move): Position {
  const { from, to } = move
  const board = position.board.slice()
  const piece = board[from]!
  const captured = board[to]
  let enPassant: number | null = null
  let capture = captured !== null

  board[from] = null
  board[to] = move.promotion ? PIECES[piece.side][move.promotion] : piece

  if (piece.type === 'pawn') {
    if (to === position.enPassant && !captured) {
      // The captured pawn is beside the mover, not on the square it lands on.
      const victim = to + (piece.side === 'light' ? -8 : 8)
      board[victim] = null
      capture = true
    } else if (Math.abs(to - from) === 16) {
      enPassant = (from + to) / 2
    }
  } else if (piece.type === 'king' && Math.abs(to - from) === 2) {
    // Castling: the rook jumps to the square the king crossed.
    const kingSide = to > from
    const rookFrom = kingSide ? from + 3 : from - 4
    const rookTo = kingSide ? from + 1 : from - 1
    board[rookTo] = board[rookFrom]
    board[rookFrom] = null
  }

  return {
    board,
    turn: other(position.turn),
    castling: stripRights(stripRights(position.castling, from), to),
    enPassant,
    halfmoves: capture || piece.type === 'pawn' ? 0 : position.halfmoves + 1,
  }
}

/** Every legal move for the side to move, promotions listed once per piece. */
export function positionMoves(position: Position): Move[] {
  const mover = position.turn
  return pseudoLegalMoves(position).filter(
    (move) => !inCheck(applyMove(position, move), mover),
  )
}

/**
 * Legal captures and promotions only — what the computer's search keeps
 * following once its ordinary depth runs out. Filtering before the legality
 * check rather than after is what makes this cheaper than `positionMoves`.
 */
export function noisyMoves(position: Position): Move[] {
  const mover = position.turn
  return pseudoLegalMoves(position).filter(
    (move) =>
      (isCapture(position, move) || move.promotion !== undefined) &&
      !inCheck(applyMove(position, move), mover),
  )
}

export function legalMoves(game: Game): Move[] {
  return positionMoves(game.position)
}

/**
 * Legal destinations for the piece on `square`, one per square — the four
 * promotion choices share a destination, and the board marks it once.
 */
export function destinations(game: Game, square: number): number[] {
  const out = new Set<number>()
  for (const move of legalMoves(game)) {
    if (move.from === square) out.add(move.to)
  }
  return [...out]
}

/** Would moving `from` → `to` need a promotion choice first? */
export function isPromotion(game: Game, from: number, to: number): boolean {
  return legalMoves(game).some(
    (move) => move.from === from && move.to === to && move.promotion,
  )
}

export function isCapture(position: Position, move: Move): boolean {
  if (position.board[move.to]) return true
  const piece = position.board[move.from]
  return piece?.type === 'pawn' && move.to === position.enPassant
}

// ---------------------------------------------------------------------------
// Repetition and the end of the game.

/**
 * Two positions are "the same" when the pieces, the side to move, the
 * castling rights and the en passant chance all match. The en passant square
 * only counts when a capture there is actually legal; otherwise a pawn's
 * double step would make every following position look new.
 */
export function repetitionKey(position: Position): string {
  let key = ''
  for (const square of position.board) {
    key += square
      ? square.side === 'light'
        ? FEN_LETTERS[square.type].toUpperCase()
        : FEN_LETTERS[square.type]
      : '.'
  }
  const c = position.castling
  key += position.turn === 'light' ? 'w' : 'b'
  key += `${c.lightKing ? 'K' : ''}${c.lightQueen ? 'Q' : ''}`
  key += `${c.darkKing ? 'k' : ''}${c.darkQueen ? 'q' : ''}`
  const ep = position.enPassant
  if (
    ep !== null &&
    positionMoves(position).some(
      (m) => m.to === ep && position.board[m.from]?.type === 'pawn',
    )
  ) {
    key += squareName(ep)
  }
  return key
}

/**
 * Neither side can ever checkmate: bare kings, a single minor piece against a
 * bare king, or nothing but kings and bishops with every bishop on the same
 * colour of square.
 */
export function insufficientMaterial(board: readonly Square[]): boolean {
  const minors: { type: PieceType; square: number }[] = []
  for (let square = 0; square < 64; square++) {
    const p = board[square]
    if (!p || p.type === 'king') continue
    if (p.type === 'pawn' || p.type === 'rook' || p.type === 'queen') {
      return false
    }
    minors.push({ type: p.type, square })
  }
  if (minors.length <= 1) return true
  if (minors.some((m) => m.type === 'knight')) return false
  const colour = isLightSquare(minors[0].square)
  return minors.every((m) => isLightSquare(m.square) === colour)
}

export function status(game: Game): Status {
  const { position } = game
  const check = inCheck(position)
  if (legalMoves(game).length === 0) {
    return check
      ? { kind: 'checkmate', winner: other(position.turn) }
      : { kind: 'draw', reason: 'stalemate' }
  }
  if (insufficientMaterial(position.board)) {
    return { kind: 'draw', reason: 'material' }
  }
  const current = game.history[game.history.length - 1]
  if (game.history.filter((key) => key === current).length >= 3) {
    return { kind: 'draw', reason: 'repetition' }
  }
  if (position.halfmoves >= 100) return { kind: 'draw', reason: 'fifty-move' }
  return { kind: 'in-progress', check }
}

function sameMove(a: Move, b: Move): boolean {
  return a.from === b.from && a.to === b.to && a.promotion === b.promotion
}

/**
 * The game after `move`. Returns the *same* game reference if the move is
 * illegal — including a pawn reaching the far row without a promotion choice,
 * or any move once the game is over — so callers can detect a no-op without
 * duplicating the guards, as Tic Tac Toe's `place` does.
 */
export function play(game: Game, move: Move): Game {
  if (status(game).kind !== 'in-progress') return game
  if (!legalMoves(game).some((m) => sameMove(m, move))) return game

  const position = applyMove(game.position, move)
  const key = repetitionKey(position)
  return {
    position,
    history: position.halfmoves === 0 ? [key] : [...game.history, key],
    lastMove: { from: move.from, to: move.to, promotion: move.promotion },
  }
}
