import type { GameOption } from '../../lib/net/protocol'
import { soloNetGame } from '../../lib/net/solo'
import { isSolved, newGame, select, type Game } from './game'
import { DIFFICULTIES, generate, type ThemeChoice } from './puzzle'
import { THEME_NAMES, type Theme } from './words'

/**
 * Word Search online, through `soloNetGame`: race (everyone gets the same
 * grid) or co-op (one grid, everyone finding words on it).
 *
 * The board is the local `Game`, without a selection under way: picking a
 * start letter stays on the player's own device, and only a finished
 * selection is sent.
 */

export type Action = { type: 'select'; from: number; to: number }

export const OPTIONS: readonly GameOption[] = [
  {
    id: 'difficulty',
    label: 'Difficulty',
    choices: DIFFICULTIES.map((d) => ({
      id: d.id,
      label: `${d.label}: ${d.blurb}`,
    })),
  },
  {
    id: 'theme',
    label: 'Theme',
    choices: [
      { id: 'surprise', label: 'Surprise me' },
      ...THEME_NAMES.map((theme) => ({ id: theme, label: theme })),
    ],
  },
]

function parse(raw: unknown, cells: number): Action | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, unknown>
  const inGrid = (n: unknown): n is number =>
    Number.isInteger(n) && (n as number) >= 0 && (n as number) < cells
  if (a.type !== 'select' || !inGrid(a.from) || !inGrid(a.to)) return null
  if (a.from === a.to) return null
  return { type: 'select', from: a.from, to: a.to }
}

/**
 * What a player may see: the grid and the list of words, but only the found
 * words' cells. Until the board is solved, a word not yet found carries no
 * cells, and its direction is a placeholder.
 */
export function hideAnswers(game: Game): Game {
  if (isSolved(game)) return game
  return {
    ...game,
    puzzle: {
      ...game.puzzle,
      placements: game.puzzle.placements.map((p) =>
        game.found.includes(p.word)
          ? p
          : { word: p.word, cells: [], direction: 'E' },
      ),
    },
  }
}

export const wordSearch = soloNetGame<Game>({
  options: OPTIONS,

  init(rng, options) {
    const difficulty =
      DIFFICULTIES.find((d) => d.id === options.difficulty)?.id ?? 'easy'
    const theme: ThemeChoice = THEME_NAMES.includes(options.theme as Theme)
      ? (options.theme as Theme)
      : 'surprise'
    return newGame(generate(difficulty, theme, rng))
  },

  apply(game, raw) {
    const action = parse(raw, game.puzzle.letters.length)
    if (!action || isSolved(game)) return null
    return select(game, action.from, action.to)
  },

  progress: (game) => game.found.length / game.puzzle.placements.length,

  // Nothing to lose: the puzzle ends when every word is found.
  finished: (game) => (isSolved(game) ? 'won' : null),

  view: hideAnswers,
})
