import { expect, test, type Page } from '@playwright/test'

/** Picks a difficulty, which is the whole of this game's setup. */
async function startMiniSudoku(page: Page, level = 'Easy') {
  await page.goto('/#/game/mini-sudoku')
  await page.getByRole('button', { name: level, exact: true }).click()
}

function board(page: Page) {
  return page.getByRole('group', { name: 'Mini Sudoku board' })
}

test('plays a move of Mini Sudoku', async ({ page }) => {
  await startMiniSudoku(page)

  // Proves the lazy chunk resolved, not just that the route changed. No mode,
  // coin toss or mark screens come before it.
  await expect(board(page)).toBeVisible()
  await expect(board(page).getByRole('button')).toHaveCount(36)

  const status = page.locator('.status')
  const before = await status.textContent()
  expect(before).toMatch(/^\d+ cells left$/)

  // Any empty cell, then a digit from the pad: the status line counts it.
  const empty = board(page)
    .getByRole('button', { name: /, empty$/ })
    .first()
  const name = (await empty.getAttribute('aria-label'))!
  const where = name.replace(/, empty$/, '')
  await empty.click()
  await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: '1', exact: true })
    .click()

  await expect(status).not.toHaveText(before!)
  await expect(
    board(page).getByRole('button', { name: new RegExp(`^${where}, 1`) }),
  ).toBeVisible()

  // Erasing puts the count back.
  await page.keyboard.press('Backspace')
  await expect(status).toHaveText(before!)
})

test('the Mini Sudoku cells keep their size as digits are placed', async ({
  page,
}) => {
  await startMiniSudoku(page)
  const cells = board(page).getByRole('button')

  const sizes = async () => {
    const boxes = await cells.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect()),
    )
    const widths = boxes.map((b) => b.width)
    const heights = boxes.map((b) => b.height)
    return {
      spread: Math.max(
        Math.max(...widths) - Math.min(...widths),
        Math.max(...heights) - Math.min(...heights),
      ),
      height: Math.max(...heights),
    }
  }

  const empty = await sizes()
  expect(empty.spread).toBeLessThan(1)

  const target = board(page)
    .getByRole('button', { name: /, empty$/ })
    .first()
  await target.click()
  await page.keyboard.press('4')

  const after = await sizes()
  expect(after.spread).toBeLessThan(1)
  expect(Math.abs(after.height - empty.height)).toBeLessThan(1)
})

test('the Mini Sudoku board fits the smallest supported window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startMiniSudoku(page, 'Hard')

  const box = (await board(page).boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  // No sideways scroll, and the pad keys stay comfortably tappable.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  const key = (await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: '1', exact: true })
    .boundingBox())!
  expect(key.height).toBeGreaterThanOrEqual(40)
  expect(key.width).toBeGreaterThanOrEqual(32)
})

test('leaving Mini Sudoku mid-puzzle abandons it', async ({ page }) => {
  await startMiniSudoku(page)
  await expect(board(page)).toBeVisible()
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  // Wait for the menu itself, not just the URL: changing the hash again
  // before the menu renders never unmounts the game, which isn't leaving.
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/mini-sudoku')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(board(page)).toHaveCount(0)
})

test('Back on the difficulty screen returns to the menu', async ({ page }) => {
  await page.goto('/#/game/mini-sudoku')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/#\/menu$/)
})
