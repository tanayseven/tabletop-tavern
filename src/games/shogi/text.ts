import {
  capturedBy,
  isDrop,
  MOVE_LIMIT,
  other,
  squareName,
  type HandKind,
  type Move,
  type Piece,
  type Position,
  type Side,
  type Status,
} from './game'

/** The words and characters a shogi screen shows, at one device and online. */

export const SIDE_LABEL: Record<Side, string> = { sente: 'Sente', gote: 'Gote' }

// The traditional characters. Ownership is shown by which way a tile
// points, never by colour; the kings differ only by convention.
export const FACE: Record<HandKind, string> = {
  rook: '飛',
  bishop: '角',
  gold: '金',
  silver: '銀',
  knight: '桂',
  lance: '香',
  pawn: '歩',
}

export const PROMOTED_FACE: Partial<Record<HandKind, string>> = {
  rook: '龍',
  bishop: '馬',
  silver: '全',
  knight: '圭',
  lance: '杏',
  pawn: 'と',
}

const PROMOTED_NAME: Partial<Record<HandKind, string>> = {
  rook: 'dragon',
  bishop: 'horse',
  silver: 'promoted silver',
  knight: 'promoted knight',
  lance: 'promoted lance',
  pawn: 'tokin',
}

export function face(piece: Piece): string {
  if (piece.kind === 'king') return piece.side === 'sente' ? '玉' : '王'
  return piece.promoted ? PROMOTED_FACE[piece.kind]! : FACE[piece.kind]
}

export function pieceName(piece: Piece): string {
  if (piece.kind === 'king' || !piece.promoted) return piece.kind
  return PROMOTED_NAME[piece.kind]!
}

/**
 * The headline for a finished game, given how to name the winner, or `null`
 * while it is still in progress.
 */
export function resultText(
  result: Status,
  name: (side: Side) => string,
): string | null {
  switch (result.kind) {
    case 'won':
      if (result.reason === 'checkmate') {
        return `Checkmate — ${name(result.winner)} wins!`
      }
      if (result.reason === 'no-moves') {
        return `No legal move — ${name(result.winner)} wins!`
      }
      return `Perpetual check — ${name(result.winner)} wins!`
    case 'draw':
      return result.reason === 'repetition'
        ? 'Draw by fourfold repetition.'
        : `Draw — the ${MOVE_LIMIT}-move limit was reached.`
    case 'in-progress':
      return null
  }
}

/** The second line for a finished game: why it ended, if that needs saying. */
export function endDetail(result: Status): string | null {
  if (result.kind === 'won' && result.reason === 'no-moves') {
    return `${SIDE_LABEL[other(result.winner)]} has no legal move, and loses.`
  }
  if (result.kind === 'won' && result.reason === 'perpetual-check') {
    return `${SIDE_LABEL[other(result.winner)]} repeated the position by checking every move.`
  }
  if (result.kind === 'draw' && result.reason === 'repetition') {
    return 'The same position occurred four times.'
  }
  return null
}

/** "Last move: Sente pawn 7g–7f." -- read off the position before the move. */
export function describeMove(position: Position, move: Move): string {
  const side = SIDE_LABEL[position.turn]
  if (isDrop(move)) {
    return `Last move: ${side} dropped a ${move.drop} on ${squareName(move.to)}.`
  }
  const piece = position.board[move.from]!
  const taken = capturedBy(position, move)
  return (
    `Last move: ${side} ${pieceName(piece)} ` +
    `${squareName(move.from)}–${squareName(move.to)}` +
    (taken ? `, taking a ${pieceName(taken)}` : '') +
    (move.promote ? ', promoting' : '') +
    '.'
  )
}
