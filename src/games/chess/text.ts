import type { DrawReason } from './game'

/** How each draw is announced, at one device and online alike. */
export const DRAW_TEXT: Record<DrawReason, string> = {
  stalemate: 'Stalemate — the game is a draw.',
  repetition: 'Draw — the same position arose three times.',
  'fifty-move': 'Draw — fifty moves each without a capture or pawn move.',
  material: 'Draw — neither side has enough left to checkmate.',
}
