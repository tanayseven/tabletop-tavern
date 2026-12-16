import { expect, test } from '@playwright/test'

test('picks a difficulty and enters a digit in Killer Sudoku', async ({
  page,
}) => {
  await page.goto('/#/game/killer-sudoku')

  // The whole setup is the difficulty choice: no mode, toss or mark screens.
  await page.getByRole('button', { name: 'Easy', exact: true }).click()

  // Proves the lazy chunk resolved and the puzzle was built, not just that
  // the route changed.
  const board = page.getByRole('group', { name: 'Killer Sudoku board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(81)

  // No givens: every cell starts empty.
  const status = page.locator('.status')
  await expect(status).toHaveText('81 cells left')

  // Select the top-left cell and place a digit from the number pad.
  await board.getByRole('button', { name: /^row 1, column 1, empty,/ }).click()
  await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: '5', exact: true })
    .click()

  await expect(status).toHaveText(/^80 cells left/)
  await expect(
    board.getByRole('button', { name: /^row 1, column 1, 5,/ }),
  ).toBeVisible()

  // Erasing it brings the count back.
  await page.keyboard.press('Backspace')
  await expect(status).toHaveText('81 cells left')

  // The game host's Menu button leaves mid-puzzle.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  // Wait for the menu itself, not just the URL: changing the hash again
  // before the menu renders never unmounts the game, which isn't leaving.
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/killer-sudoku')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('group', { name: 'Killer Sudoku board' }),
  ).toHaveCount(0)
})

test('the Killer Sudoku cells keep their size as digits are placed', async ({
  page,
}) => {
  await page.goto('/#/game/killer-sudoku')
  await page.getByRole('button', { name: 'Easy', exact: true }).click()
  const board = page.getByRole('group', { name: 'Killer Sudoku board' })
  const cells = board.getByRole('button')
  await expect(cells).toHaveCount(81)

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

  await board.getByRole('button', { name: /^row 5, column 5,/ }).click()
  await page.keyboard.press('4')

  const after = await sizes()
  expect(after.spread).toBeLessThan(1)
  expect(Math.abs(after.height - empty.height)).toBeLessThan(1)
})

test('keeps the Killer Sudoku board square at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/killer-sudoku')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()

  const board = page.getByRole('group', { name: 'Killer Sudoku board' })
  await expect(board.getByRole('button')).toHaveCount(81)
  const box = await board.boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  // No sideways scroll.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  // Every cage total stays legible: never below about 9px.
  const sizes = await board
    .locator('.total')
    .evaluateAll((els) =>
      els.map((el) => parseFloat(getComputedStyle(el).fontSize)),
    )
  expect(sizes.length).toBeGreaterThan(0)
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(9)

  // Ten keys share the board's width: about 29px wide and a full 44px tall.
  const key = (await page
    .getByRole('group', { name: 'Number pad' })
    .getByRole('button', { name: 'Erase' })
    .boundingBox())!
  expect(key.height).toBeGreaterThanOrEqual(40)
  expect(key.width).toBeGreaterThanOrEqual(24)
})

test('the Killer Sudoku board stays put when the status line grows', async ({
  page,
}) => {
  // The narrowest window, where a status mentioning problems wraps to two
  // lines; the space is reserved, so the board must not move when it does.
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/killer-sudoku')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()
  const board = page.getByRole('group', { name: 'Killer Sudoku board' })
  const cells = board.getByRole('button')
  await expect(cells).toHaveCount(81)
  const before = (await board.boundingBox())!

  // Nines across the top row: a clash, and cages over their totals.
  for (let column = 1; column <= 9; column++) {
    await board
      .getByRole('button', { name: new RegExp(`^row 1, column ${column},`) })
      .click()
    await page.keyboard.press('9')
  }
  await expect(page.locator('.status')).toHaveText(
    /clash and some cages do not add up/,
  )
  const after = (await board.boundingBox())!
  expect(Math.abs(after.y - before.y)).toBeLessThan(1)
})
