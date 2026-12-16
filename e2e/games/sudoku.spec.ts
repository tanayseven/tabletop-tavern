import { expect, test } from '@playwright/test'

test('picks a difficulty and enters a digit in Sudoku', async ({ page }) => {
  await page.goto('/#/game/sudoku')

  // The whole setup is the difficulty choice: no mode, toss or mark screens.
  await page.getByRole('button', { name: 'Easy', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Sudoku board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(81)

  const status = page.locator('.status')
  await expect(status).toHaveText(/^\d+ cells left$/)
  const before = Number((await status.textContent())?.match(/\d+/)?.[0])

  // Select the first empty cell and place a digit from the number pad.
  const empty = board.getByRole('button', { name: /, empty$/ }).first()
  const label = await empty.getAttribute('aria-label')
  await empty.click()
  await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: '5', exact: true })
    .click()

  await expect(status).toHaveText(new RegExp(`^${before - 1} cells left`))
  const where = label?.replace(/, empty$/, '') ?? ''
  await expect(
    board.getByRole('button', {
      name: new RegExp(`^${where}, 5(, conflicts)?$`),
    }),
  ).toBeVisible()

  // Erasing it brings the count back.
  await page.keyboard.press('Backspace')
  await expect(status).toHaveText(`${before} cells left`)

  // The game host's Menu button leaves mid-puzzle.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  // Wait for the menu itself, not just the URL: changing the hash again
  // before the menu renders never unmounts the game, which isn't leaving.
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/sudoku')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('group', { name: 'Sudoku board' })).toHaveCount(0)
})

test('the Sudoku cells keep their size as digits are placed', async ({
  page,
}) => {
  await page.goto('/#/game/sudoku')
  await page.getByRole('button', { name: 'Easy', exact: true }).click()
  const board = page.getByRole('group', { name: 'Sudoku board' })
  const cells = board.getByRole('button')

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

  await board
    .getByRole('button', { name: /, empty$/ })
    .first()
    .click()
  await page.keyboard.press('4')

  const after = await sizes()
  expect(after.spread).toBeLessThan(1)
  expect(Math.abs(after.height - empty.height)).toBeLessThan(1)
})

test('keeps the Sudoku board square at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/sudoku')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()

  const board = page.getByRole('group', { name: 'Sudoku board' })
  const box = await board.boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  // No sideways scroll.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  // Ten keys share the board's width: about 29px wide and a full 44px tall.
  const key = (await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: 'Erase' })
    .boundingBox())!
  expect(key.height).toBeGreaterThanOrEqual(40)
  expect(key.width).toBeGreaterThanOrEqual(24)
})
