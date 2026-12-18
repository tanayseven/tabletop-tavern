import type { DrawReason } from './game'

/** How each draw is announced, at one device and online alike. */
export const DRAW_TEXT: Record<DrawReason, string> = {
  repetition: 'Draw — the same position arose three times.',
  'sixty-move': 'Draw — sixty moves each without a capture.',
  'no-attackers': 'Draw — neither side has a piece that can cross the river.',
}
