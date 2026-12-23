import { expect, test, type Page } from '@playwright/test'

/** There is no setup screen: opening the game goes straight to a board. */
async function start(page: Page) {
  await page.goto('/#/game/merge-tiles')
  const board = page.getByRole('group', { name: 'Merge Tiles board' })
  await expect(board).toBeVisible()
  return board
}

/** Each of the four directions, tried in turn until one changes the board. */
async function slideSomewhere(page: Page) {
  const status = page.locator('.status')
  for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
    await page.keyboard.press(key)
    if ((await status.textContent())?.startsWith('Slid ')) return
  }
}

test('opens on a fresh board and slides with the keyboard', async ({
  page,
}) => {
  const board = await start(page)
  const cells = board.getByRole('img')
  await expect(cells).toHaveCount(16)

  const status = page.locator('.status')
  await expect(status).toHaveText(/^New game\./)
  await expect(page.getByLabel('Score: 0')).toBeVisible()
  await expect(page.getByLabel('Moves: 0')).toBeVisible()

  // Two tiles on an empty board can always slide at least one way.
  await slideSomewhere(page)
  await expect(status).toHaveText(/^Slid (up|down|left|right)\./)
  await expect(page.getByLabel('Moves: 1')).toBeVisible()

  // The arrow keys must not have scrolled the page.
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('the direction buttons move tiles too', async ({ page }) => {
  await start(page)
  const status = page.locator('.status')
  for (const name of ['Left', 'Up', 'Right', 'Down']) {
    await page.getByRole('button', { name, exact: true }).click()
    if ((await status.textContent())?.startsWith('Slid ')) break
  }
  await expect(status).toHaveText(/^Slid /)
})

test('the board stays square and everything fits at the minimum window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const board = await start(page)
  await slideSomewhere(page)

  const boxes = await board.getByRole('img').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { width: r.width, height: r.height }
    }),
  )
  for (const box of boxes) {
    expect(Math.abs(box.width - boxes[0].width)).toBeLessThan(1)
    expect(Math.abs(box.height - boxes[0].height)).toBeLessThan(1)
    expect(Math.abs(box.width - box.height)).toBeLessThan(1)
  }

  // The four direction buttons sit on one line.
  const tops = await page
    .locator('.directions button')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  for (const top of tops) expect(Math.abs(top - tops[0])).toBeLessThan(1)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
})
