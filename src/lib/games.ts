import type { Component } from 'svelte'
import type { OnlineModule } from './net/protocol'

export type GameStatus = 'wip' | 'ready'

/**
 * The menu's sections, in the order they appear. Every game belongs to
 * exactly one.
 */
export const CATEGORIES = [
  'Board & strategy',
  'Dice & race',
  'Tabletop & sports',
  'Puzzles',
  'Word games',
  'Card games',
] as const

export type GameCategory = (typeof CATEGORIES)[number]

export interface GameEntry {
  /** URL slug, e.g. `tic-tac-toe`. Lowercase, hyphenated, stable once shipped. */
  id: string
  title: string
  category: GameCategory
  status: GameStatus
  /**
   * Lazily imports the game's root component. Required when `status` is
   * `'ready'`; the dynamic import is what keeps each game in its own chunk so
   * the menu doesn't pay for games nobody opened.
   */
  load?: () => Promise<{ default: Component }>
  /**
   * Other names a player might search for, e.g. "Kalah" for Mancala. Never a
   * trademarked product name: the docs' rule on generic names applies here too.
   */
  keywords?: readonly string[]
  /**
   * Lazily imports the game's online rules and screen, for games that can be
   * played across devices. See `src/lib/net/protocol.ts`.
   */
  online?: () => Promise<OnlineModule>
}

/**
 * The game catalogue. This is the single source of truth for the menu and for
 * `/game/:id` routing.
 *
 * To ship a game: add its component under `src/games/<id>/`, point `load` at it,
 * and flip `status` to `'ready'`. Nothing else needs to change.
 *
 * The menu groups games by `category`; within a section they keep this order,
 * so list playable games before the ones still to come.
 */
export const GAMES: readonly GameEntry[] = [
  {
    id: 'tic-tac-toe',
    title: 'Tic Tac Toe',
    category: 'Board & strategy',
    status: 'ready',
    load: () => import('../games/tic-tac-toe/TicTacToe.svelte'),
    online: () =>
      import('../games/tic-tac-toe/online').then((module) => module.default),
  },
  {
    id: 'advanced-tic-tac-toe',
    title: 'Advanced Tic Tac Toe',
    category: 'Board & strategy',
    status: 'ready',
    load: () =>
      import('../games/advanced-tic-tac-toe/AdvancedTicTacToe.svelte'),
    online: () =>
      import('../games/advanced-tic-tac-toe/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'mini-sudoku',
    category: 'Puzzles',
    title: 'Mini Sudoku',
    status: 'ready',
    load: () => import('../games/mini-sudoku/MiniSudoku.svelte'),
    online: () =>
      import('../games/mini-sudoku/online').then((module) => module.default),
  },
  {
    id: 'sudoku',
    category: 'Puzzles',
    title: 'Sudoku',
    status: 'ready',
    load: () => import('../games/sudoku/Sudoku.svelte'),
    online: () =>
      import('../games/sudoku/online').then((module) => module.default),
  },
  {
    id: 'ludo',
    category: 'Dice & race',
    title: 'Ludo',
    status: 'ready',
    load: () => import('../games/ludo/Ludo.svelte'),
    online: () =>
      import('../games/ludo/online').then((module) => module.default),
  },
  {
    id: 'snakes-and-ladders',
    category: 'Dice & race',
    title: 'Snakes and Ladders',
    status: 'ready',
    load: () => import('../games/snakes-and-ladders/SnakesAndLadders.svelte'),
    online: () =>
      import('../games/snakes-and-ladders/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'chess',
    category: 'Board & strategy',
    title: 'Chess',
    status: 'ready',
    load: () => import('../games/chess/Chess.svelte'),
    online: () =>
      import('../games/chess/online').then((module) => module.default),
  },
  {
    id: 'minesweeper',
    category: 'Puzzles',
    title: 'Minesweeper',
    status: 'ready',
    load: () => import('../games/minesweeper/Minesweeper.svelte'),
    online: () =>
      import('../games/minesweeper/online').then((module) => module.default),
  },
  {
    id: 'checkers',
    category: 'Board & strategy',
    title: 'Checkers',
    status: 'ready',
    load: () => import('../games/checkers/Checkers.svelte'),
    online: () =>
      import('../games/checkers/online').then((module) => module.default),
  },
  {
    id: 'solitaire',
    category: 'Card games',
    title: 'Solitaire',
    status: 'ready',
    load: () => import('../games/solitaire/Solitaire.svelte'),
    online: () =>
      import('../games/solitaire/online').then((module) => module.default),
  },
  {
    id: 'four-in-a-row',
    category: 'Board & strategy',
    title: 'Four in a Row',
    status: 'ready',
    load: () => import('../games/four-in-a-row/FourInARow.svelte'),
    online: () =>
      import('../games/four-in-a-row/online').then((module) => module.default),
  },
  {
    id: 'reversi',
    category: 'Board & strategy',
    title: 'Reversi',
    status: 'ready',
    load: () => import('../games/reversi/Reversi.svelte'),
    online: () =>
      import('../games/reversi/online').then((module) => module.default),
  },
  {
    id: 'gomoku',
    category: 'Board & strategy',
    title: 'Gomoku',
    status: 'ready',
    load: () => import('../games/gomoku/Gomoku.svelte'),
    online: () =>
      import('../games/gomoku/online').then((module) => module.default),
  },
  {
    id: 'go',
    category: 'Board & strategy',
    title: 'Go',
    keywords: ['baduk', 'weiqi'],
    status: 'ready',
    load: () => import('../games/go/Go.svelte'),
    online: () => import('../games/go/online').then((module) => module.default),
  },
  {
    id: 'backgammon',
    category: 'Board & strategy',
    title: 'Backgammon',
    status: 'ready',
    load: () => import('../games/backgammon/Backgammon.svelte'),
    online: () =>
      import('../games/backgammon/online').then((module) => module.default),
  },
  {
    id: 'mancala',
    category: 'Board & strategy',
    title: 'Mancala',
    keywords: ['Kalah'],
    status: 'ready',
    load: () => import('../games/mancala/Mancala.svelte'),
    online: () =>
      import('../games/mancala/online').then((module) => module.default),
  },
  {
    id: 'dots-and-boxes',
    category: 'Board & strategy',
    title: 'Dots and Boxes',
    status: 'ready',
    load: () => import('../games/dots-and-boxes/DotsAndBoxes.svelte'),
    online: () =>
      import('../games/dots-and-boxes/online').then((module) => module.default),
  },
  {
    id: 'sea-battle',
    category: 'Board & strategy',
    title: 'Sea Battle',
    keywords: ['ships'],
    status: 'ready',
    load: () => import('../games/sea-battle/SeaBattle.svelte'),
    online: () =>
      import('../games/sea-battle/online').then((module) => module.default),
  },
  {
    id: 'dominoes',
    category: 'Board & strategy',
    title: 'Dominoes',
    status: 'ready',
    load: () => import('../games/dominoes/Dominoes.svelte'),
    online: () =>
      import('../games/dominoes/online').then((module) => module.default),
  },
  {
    id: 'chinese-checkers',
    category: 'Board & strategy',
    title: 'Chinese Checkers',
    status: 'ready',
    load: () => import('../games/chinese-checkers/ChineseCheckers.svelte'),
    online: () =>
      import('../games/chinese-checkers/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'nine-mens-morris',
    category: 'Board & strategy',
    title: "Nine Men's Morris",
    keywords: ['mill'],
    status: 'ready',
    load: () => import('../games/nine-mens-morris/NineMensMorris.svelte'),
    online: () =>
      import('../games/nine-mens-morris/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'shogi',
    category: 'Board & strategy',
    title: 'Shogi',
    keywords: ['Japanese chess'],
    status: 'ready',
    load: () => import('../games/shogi/Shogi.svelte'),
    online: () =>
      import('../games/shogi/online').then((module) => module.default),
  },
  {
    id: 'xiangqi',
    category: 'Board & strategy',
    title: 'Xiangqi',
    keywords: ['Chinese chess'],
    status: 'ready',
    load: () => import('../games/xiangqi/Xiangqi.svelte'),
    online: () =>
      import('../games/xiangqi/online').then((module) => module.default),
  },
  {
    id: 'yacht',
    category: 'Dice & race',
    title: 'Yacht',
    status: 'ready',
    load: () => import('../games/yacht/Yacht.svelte'),
    online: () =>
      import('../games/yacht/online').then((module) => module.default),
  },
  {
    id: 'farkle',
    category: 'Dice & race',
    title: 'Farkle',
    status: 'ready',
    load: () => import('../games/farkle/Farkle.svelte'),
    online: () =>
      import('../games/farkle/online').then((module) => module.default),
  },
  {
    id: 'liars-dice',
    category: 'Dice & race',
    title: "Liar's Dice",
    status: 'ready',
    load: () => import('../games/liars-dice/LiarsDice.svelte'),
    online: () =>
      import('../games/liars-dice/online').then((module) => module.default),
  },
  {
    id: 'carrom',
    category: 'Tabletop & sports',
    title: 'Carrom',
    status: 'ready',
    load: () => import('../games/carrom/Carrom.svelte'),
    online: () =>
      import('../games/carrom/online').then((module) => module.default),
  },
  {
    id: '8-ball-pool',
    category: 'Tabletop & sports',
    title: '8-Ball Pool',
    status: 'ready',
    load: () => import('../games/8-ball-pool/EightBallPool.svelte'),
    online: () =>
      import('../games/8-ball-pool/online').then((module) => module.default),
  },
  {
    id: 'mini-golf',
    category: 'Tabletop & sports',
    title: 'Mini Golf',
    status: 'ready',
    load: () => import('../games/mini-golf/MiniGolf.svelte'),
    online: () =>
      import('../games/mini-golf/online').then((module) => module.default),
  },
  {
    id: 'air-hockey',
    category: 'Tabletop & sports',
    title: 'Air Hockey',
    status: 'ready',
    load: () => import('../games/air-hockey/AirHockey.svelte'),
  },
  {
    id: 'bowling',
    category: 'Tabletop & sports',
    title: 'Bowling',
    status: 'ready',
    load: () => import('../games/bowling/Bowling.svelte'),
    online: () =>
      import('../games/bowling/online').then((module) => module.default),
  },
  {
    id: 'darts',
    category: 'Tabletop & sports',
    title: 'Darts',
    keywords: ['501'],
    status: 'ready',
    load: () => import('../games/darts/Darts.svelte'),
    online: () =>
      import('../games/darts/online').then((module) => module.default),
  },
  {
    id: 'killer-sudoku',
    category: 'Puzzles',
    title: 'Killer Sudoku',
    status: 'ready',
    load: () => import('../games/killer-sudoku/KillerSudoku.svelte'),
    online: () =>
      import('../games/killer-sudoku/online').then((module) => module.default),
  },
  {
    id: 'nonograms',
    category: 'Puzzles',
    title: 'Nonograms',
    status: 'ready',
    load: () => import('../games/nonograms/Nonograms.svelte'),
    online: () =>
      import('../games/nonograms/online').then((module) => module.default),
  },
  {
    id: 'kakuro',
    category: 'Puzzles',
    title: 'Kakuro',
    status: 'ready',
    load: () => import('../games/kakuro/Kakuro.svelte'),
    online: () =>
      import('../games/kakuro/online').then((module) => module.default),
  },
  {
    id: 'merge-tiles',
    category: 'Puzzles',
    title: 'Merge Tiles',
    status: 'ready',
    load: () => import('../games/merge-tiles/MergeTiles.svelte'),
    online: () =>
      import('../games/merge-tiles/online').then((module) => module.default),
  },
  {
    id: 'fifteen-puzzle',
    category: 'Puzzles',
    title: 'Fifteen Puzzle',
    keywords: ['sliding puzzle', '15 puzzle'],
    status: 'ready',
    load: () => import('../games/fifteen-puzzle/FifteenPuzzle.svelte'),
    online: () =>
      import('../games/fifteen-puzzle/online').then((module) => module.default),
  },
  {
    id: 'code-breaker',
    category: 'Puzzles',
    title: 'Code Breaker',
    status: 'ready',
    load: () => import('../games/code-breaker/CodeBreaker.svelte'),
    online: () =>
      import('../games/code-breaker/online').then((module) => module.default),
  },
  {
    id: 'five-letter-word-guess',
    category: 'Word games',
    title: 'Five-Letter Word Guess',
    status: 'ready',
    load: () =>
      import('../games/five-letter-word-guess/FiveLetterWordGuess.svelte'),
    online: () =>
      import('../games/five-letter-word-guess/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'hangman',
    category: 'Word games',
    title: 'Hangman',
    status: 'ready',
    load: () => import('../games/hangman/Hangman.svelte'),
    online: () =>
      import('../games/hangman/online').then((module) => module.default),
  },
  {
    id: 'word-search',
    category: 'Word games',
    title: 'Word Search',
    status: 'ready',
    load: () => import('../games/word-search/WordSearch.svelte'),
    online: () =>
      import('../games/word-search/online').then((module) => module.default),
  },
  {
    id: 'crossword',
    category: 'Word games',
    title: 'Crossword',
    status: 'ready',
    load: () => import('../games/crossword/Crossword.svelte'),
    online: () =>
      import('../games/crossword/online').then((module) => module.default),
  },
  {
    id: 'spider-solitaire',
    category: 'Card games',
    title: 'Spider Solitaire',
    status: 'ready',
    load: () => import('../games/spider-solitaire/SpiderSolitaire.svelte'),
    online: () =>
      import('../games/spider-solitaire/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'freecell',
    category: 'Card games',
    title: 'FreeCell',
    status: 'ready',
    load: () => import('../games/freecell/FreeCell.svelte'),
    online: () =>
      import('../games/freecell/online').then((module) => module.default),
  },
  {
    id: 'pyramid-solitaire',
    category: 'Card games',
    title: 'Pyramid Solitaire',
    status: 'ready',
    load: () => import('../games/pyramid-solitaire/PyramidSolitaire.svelte'),
    online: () =>
      import('../games/pyramid-solitaire/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'tripeaks-solitaire',
    category: 'Card games',
    title: 'TriPeaks Solitaire',
    status: 'ready',
    load: () => import('../games/tripeaks-solitaire/TriPeaksSolitaire.svelte'),
    online: () =>
      import('../games/tripeaks-solitaire/online').then(
        (module) => module.default,
      ),
  },
  {
    id: 'hearts',
    category: 'Card games',
    title: 'Hearts',
    status: 'ready',
    load: () => import('../games/hearts/Hearts.svelte'),
    online: () =>
      import('../games/hearts/online').then((module) => module.default),
  },
  {
    id: 'twenty-one',
    category: 'Card games',
    title: 'Twenty-One',
    keywords: ['21'],
    status: 'ready',
    load: () => import('../games/twenty-one/TwentyOne.svelte'),
  },
  {
    id: 'memory-match',
    category: 'Card games',
    title: 'Memory Match',
    keywords: ['Concentration', 'pairs'],
    status: 'ready',
    load: () => import('../games/memory-match/MemoryMatch.svelte'),
    online: () =>
      import('../games/memory-match/online').then((module) => module.default),
  },
  {
    id: 'mahjong-solitaire',
    category: 'Card games',
    title: 'Mahjong Solitaire',
    status: 'ready',
    load: () => import('../games/mahjong-solitaire/MahjongSolitaire.svelte'),
    online: () =>
      import('../games/mahjong-solitaire/online').then(
        (module) => module.default,
      ),
  },
]

export const WIP_NOTE = 'Coming soon'

export function findGame(id: string): GameEntry | undefined {
  return GAMES.find((game) => game.id === id)
}
