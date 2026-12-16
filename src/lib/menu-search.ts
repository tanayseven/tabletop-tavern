import { CATEGORIES, type GameCategory, type GameEntry } from './games'

export interface MenuSection {
  category: GameCategory
  games: GameEntry[]
}

/**
 * Lower-case, accents folded, `&` spelled out, and everything that isn't a
 * letter or digit turned into a single space -- so "Liar's" and "liars" meet,
 * and so do "Board & strategy" and "board and strategy".
 */
export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * The menu's sections for a search query: games grouped by category, in
 * category order, keeping registry order within each, with empty sections
 * dropped.
 *
 * Every word of the query has to appear somewhere in the game's title, its
 * category's name or its keywords, in any order. A blank query matches everything.
 */
export function menuSections(
  games: readonly GameEntry[],
  query: string,
): MenuSection[] {
  const words = normalise(query).split(' ').filter(Boolean)
  const matches = (game: GameEntry) => {
    const haystack = [game.title, game.category, ...(game.keywords ?? [])]
      .map(normalise)
      .join(' ')
    return words.every((word) => haystack.includes(word))
  }

  return CATEGORIES.map((category) => ({
    category,
    games: games.filter((g) => g.category === category && matches(g)),
  })).filter((section) => section.games.length > 0)
}
