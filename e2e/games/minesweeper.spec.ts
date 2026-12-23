import { expect, test, type Page } from '@playwright/test'

/** Walks the one pre-game screen -- the board size -- onto the board. */
async function start(page: Page, level: 'Beginner' | 'Intermediate') {
  await page.goto('/#/game/minesweeper')
  await page.getByRole('button', { name: level }).click()
  const board = page.getByRole('group', { name: 'Minesweeper board' })
  await expect(board).toBeVisible()
  return board
}

test('plays the first reveal of a Beginner board', async ({ page }) => {
  const board = await start(page, 'Beginner')
  const cells = board.getByRole('button')
  await expect(cells).toHaveCount(81)

  const status = page.locator('.status')
  await expect(status).toHaveText(/first one is always safe/)

  // The first reveal is always safe and always opens an area.
  await cells.nth(40).click()
  await expect(status).toHaveText(/^Reveal mode/)
  await expect(cells.nth(40)).toHaveAttribute('aria-label', /: empty$/)

  // The mode button changes what the status line says.
  await page.getByRole('button', { name: '⚑ Flag mode' }).click()
  await expect(status).toHaveText(/^Flag mode/)
})

test('right-click flags without opening the browser menu', async ({ page }) => {
  const board = await start(page, 'Beginner')
  await board.getByRole('button').first().click({ button: 'right' })
  await expect(board.getByRole('button').first()).toHaveAttribute(
    'aria-label',
    /: flagged$/,
  )
  await expect(page.getByLabel('Mines: 9')).toBeVisible()
})

test('Intermediate stays square without wrapping at the minimum window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const board = await start(page, 'Intermediate')
  const cells = board.getByRole('button')
  await expect(cells).toHaveCount(256)

  // Reveal first, so the board holds both empty and numbered cells: no cell
  // may change size when a digit lands in it.
  await cells.nth(119).click()

  const boxes = await cells.evaluateAll((els) =>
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

  // No sideways scroll, and the counter row sits on one line.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
  const heights = await page
    .locator('.toolbar > *')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  for (const top of heights) expect(Math.abs(top - heights[0])).toBeLessThan(8)

  // The row's contents fit inside it rather than spilling past the board's
  // edge, and the whole screen -- endgame row included -- fits the height.
  const spill = await page
    .locator('.toolbar')
    .evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(spill).toBeLessThanOrEqual(0)
  const stage = await page
    .locator('.stage')
    .evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(stage).toBeLessThanOrEqual(0)
})
