/**
 * The rules of shogi, as pure functions over immutable values.
 *
 * Named `game.ts` rather than `board.ts` for the same reason as Chess's and
 * Advanced Tic Tac Toe's: the board is only part of the state. Both hands, and
 * the record of every position so far (for repetition and perpetual check),
 * decide what is legal and when the game ends, and none of that can be read
 * off the squares.
 *
 * Squares are numbered 0..80 as `row * 9 + column`, reading the board the way
 * a shogi diagram is printed from Sente's side: row 0 is rank a (Gote's back
 * rank) and column 0 is file 9. So 9a is 0, 1a is 8, 5i (Sente's king) is 76.
 * Sente moves up the board (towards row 0), Gote down it.
 */

export type Side = 'sente' | 'gote'
export type Kind =
  'king' | 'rook' | 'bishop' | 'gold' | 'silver' | 'knight' | 'lance' | 'pawn'
/** The seven kinds that can be held in hand: everything but the king. */
export type HandKind = Exclude<Kind, 'king'>

export interface Piece {
  readonly side: Side
  readonly kind: Kind
  readonly promoted: boolean
}

export type Square = Piece | null
export type Hand = Readonly<Record<HandKind, number>>

/** Everything that decides which moves are legal right now. */
export interface Position {
  readonly board: readonly Square[]
  readonly hands: Readonly<Record<Side, Hand>>
  readonly turn: Side
}

/** A piece moving on the board. `promote` is whether it promotes on arrival. */
export interface BoardMove {
  readonly from: number
  readonly to: number
  readonly promote: boolean
}

/** A piece from the mover's hand placed on an empty square. */
export interface Drop {
  readonly drop: HandKind
  readonly to: number
}

export type Move = BoardMove | Drop

export type WinReason = 'checkmate' | 'no-moves' | 'perpetual-check'
export type DrawReason = 'repetition' | 'move-limit'

export type Status =
  | { kind: 'in-progress'; check: boolean }
  | { kind: 'won'; winner: Side; reason: WinReason }
  | { kind: 'draw'; reason: DrawReason }

export interface Game {
  readonly position: Position
  /** Every legal move for the side to move; empty once the game is decided. */
  readonly legal: readonly Move[]
  /**
   * Repetition keys of every position since the start, the current one last.
   * Unlike chess nothing in shogi is irreversible -- a captured piece can be
   * dropped back -- so the list is never cut.
   */
  readonly history: readonly string[]
  /** For each entry in `history`: was the side to move in check there? */
  readonly checks: readonly boolean[]
  readonly lastMove: Move | null
  readonly status: Status
}

/** Moves (each player's counted separately) after which the game is drawn. */
export const MOVE_LIMIT = 256

/** The order the hand rows show, strongest first, as is traditional. */
export const HAND_KINDS: readonly HandKind[] = [
  'rook',
  'bishop',
  'gold',
  'silver',
  'knight',
  'lance',
  'pawn',
]

export function other(side: Side): Side {
  return side === 'sente' ? 'gote' : 'sente'
}

export function isDrop(move: Move): move is Drop {
  return 'drop' in move
}

export const rowOf = (square: number) => Math.floor(square / 9)
export const columnOf = (square: number) => square % 9

const RANKS = 'abcdefghi'

/** "7g" for square 56: the file number, then the rank letter. */
export function squareName(square: number): string {
  return `${9 - columnOf(square)}${RANKS[rowOf(square)]}`
}

/** 56 for "7g". Throws on anything else, since only tests and fixtures call it. */
export function squareAt(name: string): number {
  const file = Number(name[0])
  const row = RANKS.indexOf(name[1])
  if (name.length !== 2 || !(file >= 1 && file <= 9) || row < 0) {
    throw new Error(`Not a square: ${name}`)
  }
  return row * 9 + (9 - file)
}

/** The three ranks furthest from `side`: a-c for Sente, g-i for Gote. */
export function inZone(square: number, side: Side): boolean {
  return side === 'sente' ? rowOf(square) <= 2 : rowOf(square) >= 6
}

/** Ranks between `square` and the far edge for `side`: 0 on the last rank. */
function fromFarEdge(square: number, side: Side): number {
  return side === 'sente' ? rowOf(square) : 8 - rowOf(square)
}

/** A pawn or lance on the last rank, or a knight on the last two, is stuck. */
function couldNeverMove(kind: Kind, square: number, side: Side): boolean {
  const d = fromFarEdge(square, side)
  return (
    ((kind === 'pawn' || kind === 'lance') && d === 0) ||
    (kind === 'knight' && d <= 1)
  )
}

export function canPromote(kind: Kind): boolean {
  return kind !== 'king' && kind !== 'gold'
}

// ---------------------------------------------------------------------------
// Pieces. One frozen object per kind, side and promotion, so boards share them
// and comparing two squares is a reference check. How each one moves is kept
// beside it in a table rather than on the object, so the public shape stays
// the three facts a caller needs.

type Delta = readonly [number, number] // rows, columns

interface Movement {
  /** One-square (or the knight's jump) moves. */
  readonly steps: readonly Delta[]
  /** Directions it slides along until blocked. */
  readonly slides: readonly Delta[]
  /** Indexed by direction from the piece, (dr + 1) * 3 + dc + 1. */
  readonly near: readonly boolean[]
  readonly line: readonly boolean[]
  /** The piece in the usual notation, for the repetition key: "+p". */
  readonly code: string
}

const ORTHOGONAL: readonly Delta[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
]
const DIAGONAL: readonly Delta[] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
]
const ALL_EIGHT = [...ORTHOGONAL, ...DIAGONAL]

const KINDS: readonly Kind[] = ['king', ...HAND_KINDS]

function movementOf(
  kind: Kind,
  promoted: boolean,
  side: Side,
): Omit<Movement, 'near' | 'line' | 'code'> {
  const f = side === 'sente' ? -1 : 1 // "forward", in rows
  const gold: Delta[] = [
    [f, -1],
    [f, 0],
    [f, 1],
    [0, -1],
    [0, 1],
    [-f, 0],
  ]
  if (promoted && kind === 'rook')
    return { steps: DIAGONAL, slides: ORTHOGONAL }
  if (promoted && kind === 'bishop')
    return { steps: ORTHOGONAL, slides: DIAGONAL }
  if (promoted) return { steps: gold, slides: [] }
  switch (kind) {
    case 'king':
      return { steps: ALL_EIGHT, slides: [] }
    case 'rook':
      return { steps: [], slides: ORTHOGONAL }
    case 'bishop':
      return { steps: [], slides: DIAGONAL }
    case 'gold':
      return { steps: gold, slides: [] }
    case 'silver':
      return {
        steps: [
          [f, -1],
          [f, 0],
          [f, 1],
          [-f, -1],
          [-f, 1],
        ],
        slides: [],
      }
    case 'knight':
      return {
        steps: [
          [2 * f, -1],
          [2 * f, 1],
        ],
        slides: [],
      }
    case 'lance':
      return { steps: [], slides: [[f, 0]] }
    case 'pawn':
      return { steps: [[f, 0]], slides: [] }
  }
}

const direction = ([dr, dc]: Delta) => (dr + 1) * 3 + dc + 1

const PIECES = {} as Record<Side, Record<Kind, readonly [Piece, Piece | null]>>
const MOVEMENT = new Map<Piece, Movement>()
const CODES = 'KRBGSNLP'
for (const side of ['sente', 'gote'] as const) {
  PIECES[side] = {} as Record<Kind, readonly [Piece, Piece | null]>
  for (const [i, kind] of KINDS.entries()) {
    const make = (promoted: boolean): Piece => {
      const piece: Piece = Object.freeze({ side, kind, promoted })
      const { steps, slides } = movementOf(kind, promoted, side)
      const near = new Array<boolean>(9).fill(false)
      const line = new Array<boolean>(9).fill(false)
      for (const d of steps) if (Math.abs(d[0]) <= 1) near[direction(d)] = true
      for (const d of slides) line[direction(d)] = true
      // The usual notation: upper case for Sente, "+" before a promoted piece.
      const letter = side === 'sente' ? CODES[i] : CODES[i].toLowerCase()
      const code = (promoted ? '+' : '') + letter
      MOVEMENT.set(piece, { steps, slides, near, line, code })
      return piece
    }
    PIECES[side][kind] = [make(false), canPromote(kind) ? make(true) : null]
  }
}

/** The shared object for a piece. Kings and golds have no promoted form. */
export function pieceOf(side: Side, kind: Kind, promoted = false): Piece {
  const piece = PIECES[side][kind][promoted ? 1 : 0]
  if (!piece) throw new Error(`A ${kind} cannot be promoted`)
  return piece
}

function movement(piece: Piece): Movement {
  return MOVEMENT.get(piece)!
}

// ---------------------------------------------------------------------------
// Positions.

const EMPTY_HAND: Hand = Object.freeze({
  rook: 0,
  bishop: 0,
  gold: 0,
  silver: 0,
  knight: 0,
  lance: 0,
  pawn: 0,
})

/** How many of each kind a full set has, both sides together. */
const FULL_SET: Readonly<Record<Kind, number>> = {
  king: 2,
  rook: 2,
  bishop: 2,
  gold: 4,
  silver: 4,
  knight: 4,
  lance: 4,
  pawn: 18,
}

const LETTERS: Record<string, Kind> = {
  k: 'king',
  r: 'rook',
  b: 'bishop',
  g: 'gold',
  s: 'silver',
  n: 'knight',
  l: 'lance',
  p: 'pawn',
}

const START_ROWS = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL'

/**
 * A position in the usual shogi notation: board rows from rank a, each
 * written from file 9 to file 1, upper case for Sente and lower case for
 * Gote, "+" before a promoted piece and digits for runs of empty squares.
 * `hands` is like "2P" or "Sp" ("-" or "" for none). If `rest` is given, every
 * piece of a full set not otherwise placed goes into that side's hand, which
 * is how the design doc's test positions are written.
 */
export function fromSfen(
  rows: string,
  turn: Side = 'sente',
  hands = '',
  rest?: Side,
): Position {
  const board: Square[] = []
  let promoted = false
  for (const ch of rows.replace(/\//g, '')) {
    if (ch >= '1' && ch <= '9') {
      for (let i = 0; i < Number(ch); i++) board.push(null)
    } else if (ch === '+') {
      promoted = true
    } else {
      const kind = LETTERS[ch.toLowerCase()]
      if (!kind) throw new Error(`Bad piece: ${ch}`)
      board.push(
        pieceOf(ch === ch.toUpperCase() ? 'sente' : 'gote', kind, promoted),
      )
      promoted = false
    }
  }
  if (board.length !== 81) throw new Error(`Bad board: ${rows}`)

  const held = { sente: { ...EMPTY_HAND }, gote: { ...EMPTY_HAND } }
  let count = 0
  for (const ch of hands === '-' ? '' : hands) {
    if (ch >= '0' && ch <= '9') {
      count = count * 10 + Number(ch)
      continue
    }
    const kind = LETTERS[ch.toLowerCase()]
    if (!kind || kind === 'king') throw new Error(`Bad hand: ${hands}`)
    held[ch === ch.toUpperCase() ? 'sente' : 'gote'][kind] += count || 1
    count = 0
  }

  if (rest) {
    for (const kind of HAND_KINDS) {
      const used =
        board.filter((p) => p?.kind === kind).length +
        held.sente[kind] +
        held.gote[kind]
      held[rest][kind] += FULL_SET[kind] - used
    }
  }
  return { board, hands: held, turn }
}

export function startPosition(): Position {
  return fromSfen(START_ROWS)
}

export function kingSquare(board: readonly Square[], side: Side): number {
  for (let i = 0; i < 81; i++) {
    const p = board[i]
    if (p && p.kind === 'king' && p.side === side) return i
  }
  return -1
}

/**
 * Is `target` attacked by any piece of `by`? Walks outwards from the target
 * along the eight lines, then checks the two knight squares, so the cost does
 * not depend on how many pieces are on the board.
 */
export function attacked(
  board: readonly Square[],
  target: number,
  by: Side,
): boolean {
  if (target < 0) return false
  const tr = rowOf(target)
  const tc = columnOf(target)
  for (const [dr, dc] of ALL_EIGHT) {
    let r = tr + dr
    let c = tc + dc
    let distance = 1
    while (r >= 0 && r < 9 && c >= 0 && c < 9) {
      const piece = board[r * 9 + c]
      if (piece) {
        if (piece.side === by) {
          // The direction from the piece back to the target.
          const d = (1 - dr) * 3 + 1 - dc
          const m = movement(piece)
          if ((distance === 1 && m.near[d]) || m.line[d]) return true
        }
        break
      }
      r += dr
      c += dc
      distance++
    }
  }
  // A knight two rows behind the target (from its own point of view).
  const r = by === 'sente' ? tr + 2 : tr - 2
  if (r >= 0 && r < 9) {
    for (const c of [tc - 1, tc + 1]) {
      if (c < 0 || c > 8) continue
      const piece = board[r * 9 + c]
      if (
        piece &&
        piece.side === by &&
        piece.kind === 'knight' &&
        !piece.promoted
      ) {
        return true
      }
    }
  }
  return false
}

/** Is the side to move (or `side`) in check? */
export function inCheck(
  position: Position,
  side: Side = position.turn,
): boolean {
  return attacked(position.board, kingSquare(position.board, side), other(side))
}

// ---------------------------------------------------------------------------
// Moves.

/**
 * Every move the pieces' movement allows, before asking whether it leaves the
 * mover's own king attacked. `capturesOnly` skips quiet moves and drops, for
 * the computer's search.
 */
function pseudoMoves(position: Position, capturesOnly: boolean): Move[] {
  const { board, turn } = position
  const out: Move[] = []

  for (let from = 0; from < 81; from++) {
    const piece = board[from]
    if (!piece || piece.side !== turn) continue
    const m = movement(piece)
    const r0 = rowOf(from)
    const c0 = columnOf(from)
    const add = (to: number) => {
      if (
        piece.promoted ||
        !canPromote(piece.kind) ||
        !(inZone(from, turn) || inZone(to, turn))
      ) {
        out.push({ from, to, promote: false })
        return
      }
      out.push({ from, to, promote: true })
      if (!couldNeverMove(piece.kind, to, turn))
        out.push({ from, to, promote: false })
    }
    for (const [dr, dc] of m.steps) {
      const r = r0 + dr
      const c = c0 + dc
      if (r < 0 || r > 8 || c < 0 || c > 8) continue
      const target = board[r * 9 + c]
      if (target ? target.side === turn : capturesOnly) continue
      add(r * 9 + c)
    }
    for (const [dr, dc] of m.slides) {
      let r = r0 + dr
      let c = c0 + dc
      while (r >= 0 && r < 9 && c >= 0 && c < 9) {
        const target = board[r * 9 + c]
        if (target && target.side === turn) break
        if (target || !capturesOnly) add(r * 9 + c)
        if (target) break
        r += dr
        c += dc
      }
    }
  }
  if (capturesOnly) return out

  const hand = position.hands[turn]
  const pawnFiles = new Array<boolean>(9).fill(false)
  for (let i = 0; i < 81; i++) {
    const p = board[i]
    if (p && p.side === turn && p.kind === 'pawn' && !p.promoted)
      pawnFiles[columnOf(i)] = true
  }
  for (const kind of HAND_KINDS) {
    if (!hand[kind]) continue
    for (let to = 0; to < 81; to++) {
      if (board[to] || couldNeverMove(kind, to, turn)) continue
      if (kind === 'pawn' && pawnFiles[columnOf(to)]) continue
      out.push({ drop: kind, to })
    }
  }
  return out
}

/**
 * The legal subset of `moves`: those that do not leave the mover's king
 * attacked, and no pawn drop that checkmates.
 *
 * Each candidate is tried on one scratch copy of the board and undone, rather
 * than building a whole new position for it. A drop can only ever block a
 * line, so when the king is not in check every drop is safe untested.
 */
function filterLegal(
  position: Position,
  moves: readonly Move[],
  pawnDropRule: boolean,
): Move[] {
  const { turn } = position
  const enemy = other(turn)
  const scratch = position.board.slice()
  const king = kingSquare(scratch, turn)
  const checked = attacked(scratch, king, enemy)
  const enemyKing = kingSquare(scratch, enemy)
  // The square in front of the enemy king, where a pawn would give check.
  const pawnCheck =
    enemyKing < 0 ? -1 : turn === 'sente' ? enemyKing + 9 : enemyKing - 9

  const out: Move[] = []
  for (const move of moves) {
    if (isDrop(move)) {
      if (checked) {
        scratch[move.to] = pieceOf(turn, move.drop)
        const safe = !attacked(scratch, king, enemy)
        scratch[move.to] = null
        if (!safe) continue
      }
      if (
        pawnDropRule &&
        move.drop === 'pawn' &&
        move.to === pawnCheck &&
        !hasLegalMove(applyMove(position, move))
      ) {
        continue
      }
      out.push(move)
      continue
    }
    const piece = scratch[move.from]!
    const captured = scratch[move.to]
    scratch[move.to] = piece
    scratch[move.from] = null
    const safe = !attacked(
      scratch,
      piece.kind === 'king' ? move.to : king,
      enemy,
    )
    scratch[move.from] = piece
    scratch[move.to] = captured
    if (safe) out.push(move)
  }
  return out
}

/** Every legal move and drop in `position`. */
export function positionMoves(position: Position): Move[] {
  return filterLegal(position, pseudoMoves(position, false), true)
}

/** Legal captures only, for the computer's search. */
export function captureMoves(position: Position): Move[] {
  return filterLegal(position, pseudoMoves(position, true), false)
}

/**
 * Does the side to move have any legal move at all? Used for the pawn-drop
 * rule, where the side checked by a pawn can only escape by moving the king or
 * taking the pawn -- never by a pawn drop -- so that rule cannot recurse here.
 */
function hasLegalMove(position: Position): boolean {
  const moves = pseudoMoves(position, false)
  // Board moves first: they are the likely escapes, and far fewer than drops.
  moves.sort((a, b) => Number(isDrop(a)) - Number(isDrop(b)))
  for (const move of moves) {
    if (filterLegal(position, [move], false).length > 0) return true
  }
  return false
}

/** The position after `move`, which must be legal. */
export function applyMove(position: Position, move: Move): Position {
  const { turn } = position
  const board = position.board.slice()
  let hand = position.hands[turn]
  if (isDrop(move)) {
    board[move.to] = pieceOf(turn, move.drop)
    hand = { ...hand, [move.drop]: hand[move.drop] - 1 }
  } else {
    const piece = board[move.from]!
    const captured = board[move.to]
    // A captured piece changes sides and goes into hand unpromoted. A king is
    // never actually captured in a legal game, but the search may try.
    if (captured && captured.kind !== 'king') {
      hand = { ...hand, [captured.kind]: hand[captured.kind] + 1 }
    }
    board[move.to] = move.promote ? pieceOf(turn, piece.kind, true) : piece
    board[move.from] = null
  }
  return {
    board,
    hands: { ...position.hands, [turn]: hand },
    turn: other(turn),
  }
}

export function sameMove(a: Move, b: Move): boolean {
  if (isDrop(a) || isDrop(b)) {
    return isDrop(a) && isDrop(b) && a.drop === b.drop && a.to === b.to
  }
  return a.from === b.from && a.to === b.to && a.promote === b.promote
}

/** The piece a move takes, if any. */
export function capturedBy(position: Position, move: Move): Piece | null {
  return isDrop(move) ? null : position.board[move.to]
}

// ---------------------------------------------------------------------------
// Games.

/** Identifies a position for repetition: pieces, both hands, side to move. */
export function positionKey(position: Position): string {
  let key = ''
  for (const piece of position.board) key += piece ? movement(piece).code : '.'
  for (const side of ['sente', 'gote'] as const) {
    key += '|'
    for (const kind of HAND_KINDS) key += position.hands[side][kind] + ','
  }
  return key + position.turn[0]
}

export function gameFrom(position: Position): Game {
  const legal = positionMoves(position)
  const check = inCheck(position)
  const status: Status =
    legal.length === 0
      ? {
          kind: 'won',
          winner: other(position.turn),
          reason: check ? 'checkmate' : 'no-moves',
        }
      : { kind: 'in-progress', check }
  return {
    position,
    legal: status.kind === 'in-progress' ? legal : [],
    history: [positionKey(position)],
    checks: [check],
    lastMove: null,
    status,
  }
}

export function newGame(): Game {
  return gameFrom(startPosition())
}

/** Moves made so far in this game. */
export function plies(game: Game): number {
  return game.history.length - 1
}

/**
 * The result after a position has occurred for the fourth time. If one player
 * gave check with every one of their moves since its first occurrence, that
 * player loses; otherwise it is a draw.
 */
function repetitionResult(
  history: readonly string[],
  checks: readonly boolean[],
  lastMover: Side,
): Status {
  const last = history.length - 1
  const first = history.indexOf(history[last])
  const checkedEveryMove = (side: Side) => {
    let any = false
    for (let i = first + 1; i <= last; i++) {
      const mover = (last - i) % 2 === 0 ? lastMover : other(lastMover)
      if (mover !== side) continue
      any = true
      if (!checks[i]) return false
    }
    return any
  }
  const sente = checkedEveryMove('sente')
  const gote = checkedEveryMove('gote')
  if (sente !== gote) {
    return {
      kind: 'won',
      winner: sente ? 'gote' : 'sente',
      reason: 'perpetual-check',
    }
  }
  return { kind: 'draw', reason: 'repetition' }
}

/**
 * Plays `move` if it is legal, returning the new game. An illegal move -- or
 * any move once the game is over -- returns the same game unchanged, so a
 * caller can tell by reference.
 */
export function play(game: Game, move: Move): Game {
  if (game.status.kind !== 'in-progress') return game
  const legal = game.legal.find((m) => sameMove(m, move))
  if (!legal) return game

  const mover = game.position.turn
  const position = applyMove(game.position, legal)
  const moves = positionMoves(position)
  const check = inCheck(position)
  const key = positionKey(position)
  const history = [...game.history, key]
  const checks = [...game.checks, check]

  let status: Status
  if (moves.length === 0) {
    // Checkmate, or no legal move at all: in shogi both lose. This is decided
    // before the move limit, so a mate on the 256th move still wins.
    status = {
      kind: 'won',
      winner: mover,
      reason: check ? 'checkmate' : 'no-moves',
    }
  } else if (history.filter((k) => k === key).length >= 4) {
    status = repetitionResult(history, checks, mover)
  } else if (history.length - 1 >= MOVE_LIMIT) {
    status = { kind: 'draw', reason: 'move-limit' }
  } else {
    status = { kind: 'in-progress', check }
  }

  return {
    position,
    legal: status.kind === 'in-progress' ? moves : [],
    history,
    checks,
    lastMove: legal,
    status,
  }
}

// ---------------------------------------------------------------------------
// Questions the board asks.

/** Squares the piece on `from` may move to (each once, whatever promotion). */
export function destinations(game: Game, from: number): number[] {
  const out = new Set<number>()
  for (const m of game.legal) if (!isDrop(m) && m.from === from) out.add(m.to)
  return [...out]
}

/** Squares a piece of `kind` from the mover's hand may be dropped on. */
export function dropTargets(game: Game, kind: HandKind): number[] {
  return game.legal
    .filter((m): m is Drop => isDrop(m) && m.drop === kind)
    .map((m) => m.to)
}

/**
 * Whether moving `from` to `to` promotes: `choice` when the player must be
 * asked, `forced` when the piece could otherwise never move again, `never`
 * when promotion is not possible.
 */
export function promotionFor(
  game: Game,
  from: number,
  to: number,
): 'choice' | 'forced' | 'never' {
  const options = game.legal.filter(
    (m) => !isDrop(m) && m.from === from && m.to === to,
  ) as BoardMove[]
  const yes = options.some((m) => m.promote)
  const no = options.some((m) => !m.promote)
  if (yes && no) return 'choice'
  return yes ? 'forced' : 'never'
}

// ---------------------------------------------------------------------------
// Notation, for tests and fixtures: "7g7f", "8h2b+" (promote), "P*5e" (drop).

const DROP_LETTERS: Record<string, HandKind> = {
  R: 'rook',
  B: 'bishop',
  G: 'gold',
  S: 'silver',
  N: 'knight',
  L: 'lance',
  P: 'pawn',
}

/** Parses a move; a board move without "+" does not promote. */
export function parseMove(text: string): Move {
  if (text[1] === '*') {
    const drop = DROP_LETTERS[text[0]]
    if (!drop) throw new Error(`Not a move: ${text}`)
    return { drop, to: squareAt(text.slice(2, 4)) }
  }
  return {
    from: squareAt(text.slice(0, 2)),
    to: squareAt(text.slice(2, 4)),
    promote: text[4] === '+',
  }
}

export function moveText(move: Move): string {
  if (isDrop(move)) {
    const letter = Object.keys(DROP_LETTERS).find(
      (k) => DROP_LETTERS[k] === move.drop,
    )
    return `${letter}*${squareName(move.to)}`
  }
  return squareName(move.from) + squareName(move.to) + (move.promote ? '+' : '')
}

/** Plays a space-separated list of moves, throwing on the first illegal one. */
export function playAll(game: Game, moves: string): Game {
  for (const text of moves.split(/\s+/).filter(Boolean)) {
    const next = play(game, parseMove(text))
    if (next === game) throw new Error(`Illegal move: ${text}`)
    game = next
  }
  return game
}
