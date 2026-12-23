import { expect, test, type Page } from '@playwright/test'

type Scenario = {
  /** The buttons between opening the game and its play screen. */
  clicks: string[]
  /** Gets past an opening message that is taller than any later one. */
  settle?: (page: Page) => Promise<void>
  /** Changes the game a few times, so the log fills up. */
  play: (page: Page) => Promise<void>
  /** Something the log must then say. */
  says: RegExp
}

const HOT_SEAT = ['Player vs Player', 'Heads', 'Continue']

const GAMES: Record<string, Scenario> = {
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

const SIZES = [
  { width: 400, height: 600 },
  { width: 600, height: 600 },
  { width: 600, height: 900 },
  { width: 1280, height: 900 },
]

/** Where the board is, and how far the screen scrolls. */
function layout(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    const slot = document.querySelector('.board-slot')!
    const { x, y, width, height } = slot.getBoundingClientRect()
    return {
      board: { x, y, width, height },
      sideways: stage.scrollWidth - stage.clientWidth,
      down: stage.scrollHeight - stage.clientHeight,
    }
  })
}

for (const [id, { clicks, settle, play, says }] of Object.entries(GAMES)) {
  for (const size of SIZES) {
    test(`${id} keeps a history at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(`/#/game/${id}`)
      for (const name of clicks) {
        await page.getByRole('button', { name, exact: true }).click()
      }
      const log = page.getByRole('log')
      const open = page.getByRole('button', { name: 'History', exact: true })
      const hide = page.getByRole('button', { name: 'Hide history' })
      const show = page.getByRole('button', { name: 'Show history' })
      await expect(open.or(log)).toBeVisible()
      await settle?.(page)
      const before = await layout(page)
      const beside = await log.isVisible()

      await play(page)
      if (beside) {
        // Entries never move the board or lengthen the screen.
        expect(await layout(page)).toEqual(before)
        const panel = (await page
          .getByRole('region', { name: 'History' })
          .boundingBox())!
        const tiles = (await page.locator('.hud').boundingBox())!
        const { board } = before
        expect(panel.y).toBeGreaterThanOrEqual(tiles.y + tiles.height)
        expect(panel.y + panel.height).toBeCloseTo(board.y + board.height, 0)
        expect(panel.width).toBeGreaterThanOrEqual(116)
        expect(panel.x + panel.width).toBeLessThanOrEqual(size.width)
        // Clear of every part of the board.
        const right = await page.evaluate(() =>
          Math.max(
            ...[...document.querySelectorAll('.board-slot *')]
              .map((el) => el.getBoundingClientRect())
              .filter((r) => r.width > 0)
              .map((r) => r.right),
          ),
        )
        expect(panel.x).toBeGreaterThanOrEqual(right)
      } else {
        await open.click()
        await expect(hide).toBeFocused()
      }
      if (process.env.HISTORY_SHOTS) {
        await page.waitForTimeout(300)
        await page.screenshot({
          path: `${process.env.HISTORY_SHOTS}/${id}-${size.width}x${size.height}.png`,
        })
      }

      await expect(log).toContainText('New game')
      await expect(log).toContainText(says)
      // It follows the newest entry, and nothing in it spills sideways.
      const scroll = await log.evaluate((el) => ({
        left: el.scrollHeight - el.clientHeight - el.scrollTop,
        wide: el.scrollWidth - el.clientWidth,
      }))
      expect(scroll.left).toBeLessThan(2)
      expect(scroll.wide).toBeLessThanOrEqual(0)
      expect(await layout(page)).toEqual(before)

      if (beside) {
        await hide.click()
        await expect(log).toHaveCount(0)
        await expect(show).toBeFocused()
        expect(await layout(page)).toEqual(before)
        await show.click()
      } else {
        await page.keyboard.press('Escape')
        await expect(log).toHaveCount(0)
        await expect(open).toBeFocused()
        await open.click()
        await hide.click()
        await expect(open).toBeFocused()
      }
      expect(await layout(page)).toEqual(before)
    })
  }
}

test('hiding the history lasts, in every game', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 })
  await page.goto('/#/game/merge-tiles')
  await page.getByRole('button', { name: 'Hide history' }).click()
  await page.goto('/#/game/minesweeper')
  await page.reload()
  await page.getByRole('button', { name: 'Beginner' }).click()
  await expect(page.getByRole('button', { name: 'Show history' })).toBeVisible()
  await expect(page.getByRole('log')).toHaveCount(0)
})

test('the log scrolls with the arrow keys, without playing them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 600 })
  await page.goto('/#/game/merge-tiles')
  await GAMES['merge-tiles'].play(page)
  const moves = page.locator('.hud').getByLabel(/^Moves: /)
  const count = await moves.getAttribute('aria-label')
  const log = page.getByRole('log')
  await log.focus()
  const end = await log.evaluate((el) => el.scrollTop)
  expect(end).toBeGreaterThan(0)
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeLessThan(end)
  expect(await moves.getAttribute('aria-label')).toBe(count)
})
