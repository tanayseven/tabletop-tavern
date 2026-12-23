import { expect, test, type Page } from '@playwright/test'
import { GAMES as REGISTRY } from '../../src/lib/games'

async function hotSeat(page: Page, id: string, mark: string) {
  await page.goto(`/#/game/${id}`)
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: mark, exact: true }).click()
}

/** The buttons between opening each game and its play screen; `A|B` is either. */
const GAMES: Record<string, string[]> = {
  '8-ball-pool': ['Player vs Player', 'Heads', 'Continue', 'Break'],
  'advanced-tic-tac-toe': ['Player vs Player', 'Heads', 'Continue', 'X'],
  'air-hockey': ['Player vs Player', 'Heads', 'Continue', 'Rust'],
  backgammon: ['Player vs Player', 'Heads', 'Continue', 'Light'],
  bowling: ['Continue', 'Step by step'],
  carrom: ['Player vs Player', 'Heads', 'Continue', 'White'],
  checkers: ['Player vs Player', 'Heads', 'Continue', 'Dark'],
  chess: ['Player vs Player', 'Heads', 'Continue', 'Light'],
  'chinese-checkers': ['Player vs Player', 'Heads', 'Continue', 'Ruby'],
  'code-breaker': ['Hard'],
  crossword: ['Hard'],
  darts: ['Player vs Player', 'Continue', 'Heads', 'Continue', 'Throw first'],
  dominoes: [
    'Draw',
    'Player vs Player',
    'Heads',
    'Continue',
    'Lead the first hand',
    "Show Player 1's tiles|Show Player 2's tiles",
  ],
  'dots-and-boxes': ['Player vs Player', 'Continue', 'Heads', 'Continue', 'X'],
  farkle: ['Player vs Player', 'Heads', 'Continue', 'Roll first'],
  'fifteen-puzzle': ['Easy'],
  'five-letter-word-guess': ['Standard'],
  'four-in-a-row': ['Player vs Player', 'Heads', 'Continue', 'Solid'],
  freecell: ['Random Deal'],
  go: ['Player vs Player', '9 by 9|9×9|9x9', 'Heads', 'Continue', 'Black'],
  gomoku: ['Player vs Player', 'Heads', 'Continue', 'Black'],
  hangman: ['Player vs Computer', 'Easy'],
  hearts: ['Easy', 'To 100 points'],
  kakuro: ['Hard'],
  'killer-sudoku': ['Hard'],
  'liars-dice': ['4 players', 'Medium', 'Roll for first bid', 'Start'],
  ludo: ['4 players', 'Continue', 'Medium', 'Roll for first turn', 'Start'],
  'mahjong-solitaire': ['Pagoda, 144 tiles', 'Winnable'],
  mancala: ['Player vs Player', 'Heads', 'Continue', 'Go first'],
  'memory-match': ['Small (4×4)', 'Player vs Player', 'Heads', 'Continue'],
  'merge-tiles': [],
  minesweeper: ['Beginner'],
  'mini-golf': ['1 player', 'Quick round', 'Tee off'],
  'mini-sudoku': ['Easy'],
  'nine-mens-morris': ['Player vs Player', 'Heads', 'Continue', 'Light'],
  nonograms: ['Hard'],
  'pyramid-solitaire': ['Standard'],
  reversi: ['Player vs Player', 'Heads', 'Continue', 'Dark'],
  'sea-battle': [
    'Player vs Computer',
    'Easy',
    'Heads',
    'Continue',
    'Fire first|Random fleet',
    'Random fleet',
    'Ready',
  ],
  shogi: ['Player vs Player', 'Heads', 'Continue', 'Sente'],
  'snakes-and-ladders': ['4 players', 'Continue', 'Start'],
  solitaire: ['Draw One'],
  'spider-solitaire': ['One suit'],
  sudoku: ['Easy'],
  'tic-tac-toe': ['Player vs Player', 'Heads', 'Continue', 'X'],
  'tripeaks-solitaire': ['Deal'],
  'twenty-one': ['Start'],
  'word-search': ['Hard', 'Surprise me'],
  xiangqi: ['Player vs Player', 'Heads', 'Continue', 'Red'],
  yacht: ['4 players', 'Continue', 'Medium'],
}

/**
 * Screens with more rows than a short window holds, whatever the tiles do.
 * They scroll, as they did before they had tiles; every other one must fit.
 */
const SCROLLS: Record<string, string[]> = {
  'air-hockey': ['400x600'],
  bowling: ['400x600', '600x600'],
  crossword: ['1280x900', '400x600', '600x600', '600x900'],
  'liars-dice': ['400x600', '600x600'],
  ludo: ['400x600', '600x600'],
  'merge-tiles': ['400x600', '600x600'],
  minesweeper: ['600x600'],
  'nine-mens-morris': ['400x600'],
  shogi: ['400x600', '600x600'],
  'snakes-and-ladders': ['400x600', '600x600'],
  solitaire: ['600x600'],
  yacht: ['400x600', '600x600'],
}

const SIZES = [
  { width: 400, height: 600 },
  { width: 600, height: 600 },
  { width: 600, height: 900 },
  { width: 1280, height: 900 },
]

test('every game is covered here', () => {
  expect(Object.keys(GAMES).sort()).toEqual(REGISTRY.map((g) => g.id).sort())
})

for (const [id, clicks] of Object.entries(GAMES)) {
  test(`${id}'s stats sit beside or above the board at every size`, async ({
    page,
  }) => {
    await page.setViewportSize(SIZES[0])
    await page.goto(`/#/game/${id}`)
    for (const names of clicks) {
      const [first, ...others] = names
        .split('|')
        .map((name) => page.getByRole('button', { name, exact: true }))
      await others
        .reduce((all, next) => all.or(next), first)
        .first()
        .click()
    }
    await expect(page.getByRole('group', { name: 'Game stats' })).toBeVisible()

    for (const size of SIZES) {
      await page.setViewportSize(size)
      const at = `${size.width}x${size.height}`
      const read = () =>
        page.evaluate(() => {
          const tiles = document.querySelector('.hud')!.getBoundingClientRect()
          const slot = document.querySelector('.board-slot')!
          const boards = [...slot.querySelectorAll('*')]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0 && r.height > 0)
          const stage = document.querySelector('.stage')!
          const apart = boards.every(
            (r) =>
              tiles.right <= r.left + 1 ||
              tiles.left >= r.right - 1 ||
              tiles.bottom <= r.top + 1 ||
              tiles.top >= r.bottom - 1,
          )
          return {
            apart,
            onScreen: tiles.left >= 0 && tiles.right <= window.innerWidth,
            sideways: stage.scrollWidth - stage.clientWidth,
            down: stage.scrollHeight - stage.clientHeight,
          }
        })
      // Polled: the layout answers a resize a frame later.
      await expect
        .poll(async () => {
          const seen = await read()
          return {
            ...seen,
            down: SCROLLS[id]?.includes(at) ? 0 : seen.down,
          }
        }, `${id} at ${at}`)
        .toEqual({ apart: true, onScreen: true, sideways: 0, down: 0 })
    }
  })
}

test('the turn passes between tiles and a result never moves the board', async ({
  page,
}) => {
  await hotSeat(page, 'tic-tac-toe', 'X')
  const board = page.getByRole('grid', { name: 'Tic Tac Toe board' })
  const before = await board.boundingBox()
  const cells = board.getByRole('button')
  await expect(page.getByLabel(/\(X\): 0 won, to play/)).toBeVisible()
  await cells.nth(0).click()
  await expect(page.getByLabel(/\(O\): 0 won, to play/)).toBeVisible()
  for (const cell of [3, 1, 4, 2]) await cells.nth(cell).click()
  await expect(page.getByText('X wins!')).toBeVisible()
  await expect(page.getByLabel(/\(X\): 1 won$/)).toBeVisible()
  expect(await board.boundingBox()).toEqual(before)
})
