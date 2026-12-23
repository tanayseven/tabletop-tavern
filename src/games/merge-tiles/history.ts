import { TARGET, type Game } from './game'

/** The last slide, as the History section words it. */
export function slideText(game: Game): string {
  if (game.last === null) return ''
  const { direction, gained } = game.last
  return `Slid ${direction}${gained > 0 ? `, +${gained}` : ''}`
}

/** What the slide ended, or null while the game simply goes on. */
export function outcomeText(game: Game): string | null {
  if (game.phase === 'won') return `Made ${TARGET}`
  if (game.phase === 'over') return `No moves left. Score ${game.score}`
  return null
}
