import type { Status } from './game'

/** Why the game was won, for the status line at one device and online. */
export function winText(result: Extract<Status, { kind: 'won' }>): string {
  const loser = result.winner === 'dark' ? 'Light' : 'Dark'
  return result.reason === 'no-pieces'
    ? `${loser} has no pieces left`
    : `${loser} has no legal move`
}

export const DRAW_TEXT =
  'Draw — forty moves each without a capture or a crowning'
