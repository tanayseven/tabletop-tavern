import { expect } from '@playwright/test'
import { HOT_SEAT, type Scenario } from './scenario'

/** The first five, checked at every window size. */
export const pilots: Record<string, Scenario> = {
  'tic-tac-toe': {
    clicks: [...HOT_SEAT, 'X'],
    play: async (page) => {
      const cells = page.getByRole('grid').getByRole('button')
      for (const cell of [0, 3, 1, 4, 2]) await cells.nth(cell).click()
    },
    says: /X wins/,
  },
  'merge-tiles': {
    clicks: [],
    // In a wide system font the instructions take a third line, which the
    // first slide gives back.
    settle: async (page) => {
      for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight']) {
        await page.keyboard.press(key)
      }
      await expect(page.locator('.status')).toHaveText(/slid|slide/i)
    },
    play: async (page) => {
      for (let i = 0; i < 8; i++) {
        for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight']) {
          await page.keyboard.press(key)
        }
      }
    },
    says: /Slid (left|down|right)/,
  },
  minesweeper: {
    clicks: ['Beginner'],
    play: async (page) => {
      const cells = page
        .getByRole('group', { name: 'Minesweeper board' })
        .getByRole('button')
      for (let i = 0; i < 9; i++) await cells.nth(i).click({ button: 'right' })
      await cells.nth(0).click({ button: 'right' })
    },
    says: /Unflagged row 1, column 1/,
  },
  backgammon: {
    clicks: [...HOT_SEAT, 'Light'],
    play: async (page) => {
      const opening = page.getByRole('button', { name: 'Opening roll' })
      while (await opening.isVisible()) {
        await opening.click()
        await expect(page.getByRole('img', { name: 'rolling' })).toHaveCount(0)
      }
      const board = page.getByRole('group', { name: 'Backgammon board' })
      const target = board.getByRole('button', { name: /move here with/ })
      const points = board.getByRole('button', { name: /^Point / })
      for (let i = 0; i < 24 && (await target.count()) === 0; i++) {
        await points.nth(i).click()
      }
      await target.first().click()
      await page.getByRole('button', { name: 'Undo' }).click()
    },
    says: /Took back \d+\/\d+/,
  },
  solitaire: {
    clicks: ['Draw One'],
    play: async (page) => {
      const stock = page.locator('.table .pile').first().getByRole('button')
      for (let i = 0; i < 8; i++) await stock.click()
      await page.getByRole('button', { name: 'Undo' }).click()
    },
    says: /Took back: Drew /,
  },
}
