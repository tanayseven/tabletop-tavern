import { expect, test } from '@playwright/test'

test('picks a difficulty and types a letter in Crossword', async ({ page }) => {
  await page.goto('/#/game/crossword')

  // The whole setup is the difficulty choice: no mode, toss or mark screens.
  await page.getByRole('button', { name: 'Easy', exact: true }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const grid = page.getByRole('group', { name: 'Crossword grid' })
  await expect(grid).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(/^\d+ squares left to fill\.$/)
  const before = Number((await status.textContent())?.match(/\d+/)?.[0])

  // A new puzzle starts on the first square of 1 Across, ready to type.
  const selected = grid.locator('[aria-current="true"]')
  await expect(selected).toHaveAttribute('aria-label', /1 Across.*, empty$/)
  const where = (await selected.getAttribute('aria-label'))?.replace(
    /, empty$/,
    '',
  )

  await page
    .getByRole('group', { name: 'Letter keys' })
    .getByRole('button', { name: 'Letter A' })
    .click()

  await expect(status).toHaveText(`${before - 1} squares left to fill.`)
  await expect(
    grid.getByRole('button', { name: `${where}, A`, exact: true }),
  ).toBeVisible()

  // Backspace on the now-empty next square steps back and erases the A.
  await grid.locator('[aria-current="true"]').focus()
  await page.keyboard.press('Backspace')
  await expect(status).toHaveText(`${before} squares left to fill.`)

  // The game host's Menu button leaves mid-puzzle.
  await page.getByRole('button', { name: '← Menu' }).click()
  await expect(page).toHaveURL(/#\/menu$/)
  await expect(
    page.getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible()

  // Nothing was saved: coming back starts again at the difficulty choice.
  await page.goto('/#/game/crossword')
  await expect(
    page.getByRole('button', { name: 'Easy', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('group', { name: 'Crossword grid' })).toHaveCount(
    0,
  )
})

test('the Crossword squares keep their size as letters are typed', async ({
  page,
}) => {
  await page.goto('/#/game/crossword')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()
  const squares = page
    .getByRole('group', { name: 'Crossword grid' })
    .getByRole('button')

  const sizes = async () => {
    const boxes = await squares.evaluateAll((els) =>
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

  await page.keyboard.press('W')
  await page.keyboard.press('Q')

  const after = await sizes()
  expect(after.spread).toBeLessThan(1)
  expect(Math.abs(after.height - empty.height)).toBeLessThan(1)
})

test('fits status, clue bar, grid and keys at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/crossword')
  await page.getByRole('button', { name: 'Hard', exact: true }).click()

  const grid = page.getByRole('group', { name: 'Crossword grid' })
  const box = (await grid.boundingBox())!
  expect(Math.abs(box.width - box.height)).toBeLessThan(1)

  // No sideways scroll.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  // The bottom row of keys is on screen without scrolling.
  const erase = (await page
    .getByRole('group', { name: 'Letter keys' })
    .getByRole('button', { name: 'Erase' })
    .boundingBox())!
  expect(erase.y + erase.height).toBeLessThanOrEqual(600)
  // 28px tall here: three taller rows would not fit under the 330px grid.
  expect(erase.height).toBeGreaterThanOrEqual(27.5)
})
