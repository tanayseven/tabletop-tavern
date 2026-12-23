import type { Page } from '@playwright/test'

import { HOT_SEAT, type Scenario } from './scenario'

/** Clicks the squares in turn; every board names them "e2, …" to assistive tech. */
async function clickAll(
  page: Page,
  board: string | RegExp,
  squares: string | string[],
) {
  const group = page.getByRole('group', { name: board })
  for (const square of typeof squares === 'string'
    ? squares.split(' ')
    : squares) {
    await group.getByRole('button', { name: new RegExp(`^${square},`) }).click()
  }
}

const column = (n: number) => `Column ${n}`

export const boards: Record<string, Scenario> = {
  'advanced-tic-tac-toe': {
    clicks: [...HOT_SEAT, 'X'],
    play: async (page) => {
      const cells = page
        .getByRole('group', { name: 'Advanced Tic Tac Toe board' })
        .getByRole('button')
      // Each cell sends the next player to the board it names: 9 a board.
      for (const [board, cell] of [
        [4, 0],
        [0, 4],
        [4, 8],
        [8, 4],
        [4, 4],
      ]) {
        await cells.nth(board * 9 + cell).click()
      }
    },
    says: /Player \d \(X\).*Centre board: top-left/,
  },
  'four-in-a-row': {
    clicks: [...HOT_SEAT, 'Solid'],
    play: (page) =>
      clickAll(page, 'Four in a Row board', [1, 1, 2, 2, 3, 3, 4].map(column)),
    says: /Solid wins, four in a row/,
  },
  gomoku: {
    clicks: [...HOT_SEAT, 'Black'],
    play: (page) => clickAll(page, 'Gomoku board', 'H8 H9 I8 I9 G8 G9'),
    says: /Player \d \(White\).*H9/,
  },
  reversi: {
    clicks: [...HOT_SEAT, 'Dark'],
    play: (page) => clickAll(page, 'Reversi board', 'd3 c3 c4'),
    says: /d3, flips 1/,
  },
  go: {
    clicks: ['Player vs Player', '9×9', 'Heads', 'Continue', 'Black'],
    play: async (page) => {
      await clickAll(page, /^Go board/, 'B1 A1 A2 E5')
      await page.getByRole('button', { name: 'Pass (Black)' }).click()
    },
    says: /A2, takes 1.*Passed/,
  },
  checkers: {
    clicks: [...HOT_SEAT, 'Dark'],
    play: (page) => clickAll(page, 'Checkers board', 'f6 e5 a3 b4 g7 f6'),
    says: /f6–e5.*a3–b4/,
  },
  chess: {
    clicks: [...HOT_SEAT, 'Light'],
    play: (page) => clickAll(page, 'Chess board', 'e2 e4 d7 d5 e4 d5 d8 d5'),
    says: /Queen d8–d5, takes pawn/,
  },
  xiangqi: {
    clicks: [...HOT_SEAT, 'Red'],
    play: (page) => clickAll(page, 'Xiangqi board', 'h3 e3 h10 g8 e3 e7'),
    says: /Cannon e3–e7, takes soldier/,
  },
  shogi: {
    clicks: [...HOT_SEAT, 'Sente'],
    play: (page) => clickAll(page, 'Shogi board', '7g 7f 3c 3d 2g 2f'),
    says: /Pawn 7g–7f/,
  },
}
