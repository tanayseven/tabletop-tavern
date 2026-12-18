import type { GameCategory } from '../lib/games'

/** Where the game lives on the website, now that the landing page has `/`. */
export const PLAY_PATH = '/play/'

/** A link straight into one game, past the splash and the menu. */
export function gameUrl(id: string): string {
  return `${PLAY_PATH}#/game/${id}`
}

/**
 * Until the landing page, the game was served at `/`, so links shared from
 * it look like `/#/game/chess`. Those go on to the same place under
 * `/play/`; anything else stays on the landing page.
 */
export function legacyRedirect(hash: string): string | null {
  return hash.startsWith('#/') ? `${PLAY_PATH}${hash}` : null
}

/**
 * One line under each category's heading. A `Record` over the category type,
 * so adding a category to the registry fails the typecheck until it has one.
 */
export const CATEGORY_INTROS: Record<GameCategory, string> = {
  'Board & strategy':
    'From three in a row to the great games of chess, go and shogi, against a friend or the computer.',
  'Dice & race':
    'Roll, race and push your luck, around the board or for the highest score.',
  'Tabletop & sports':
    'The games from the back room of the tavern: aim, flick and putt your way to a win.',
  Puzzles:
    'Numbers, logic and sliding tiles, for one player, at your own pace.',
  'Word games': 'Guess, find and fill in words against the clock or yourself.',
  'Card games':
    'Patience games for one, and a seat at the table for Hearts and Twenty-One.',
}

/** The anchor each category's section is reachable at. */
export function categoryAnchor(category: GameCategory): string {
  return category
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
