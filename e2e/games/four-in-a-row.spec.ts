import { expect, test, type Page } from '@playwright/test'

const BOARD = 'Four in a Row board'

/** Column `n`, numbered 1 to 7 as the player sees them. */
function column(page: Page, n: number) {
  return page
    .getByRole('group', { name: BOARD })
    .getByRole('button', { name: new RegExp(`^Column ${n},`) })
}

/**
 * The setup sequence from docs/four-in-a-row.html, hot-seat. The toss is
 * random, so whoever wins it picks Solid and Solid moves first either way.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/four-in-a-row')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Solid', exact: true }).click()
}

test('drops the opening discs of hot-seat Four in a Row', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(7)

  const status = page.locator('.status')
  await expect(status).toHaveText(/'s turn \(Solid\)/)

  await column(page, 4).click()
  await expect(status).toHaveText(/'s turn \(Ring\)/)
  await expect(column(page, 4)).toHaveAccessibleName(
    'Column 4, 5 spaces free; 1 Solid, 0 Ring, top disc Solid',
  )

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('keeps seven equal columns at the smallest window, with no sideways scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const board = page.getByRole('group', { name: BOARD })
  const before = await board.boundingBox()
  const widths = await board
    .getByRole('button')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width))
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1)

  // Six-sevenths as tall as it is wide.
  expect(before!.height / before!.width).toBeCloseTo(6 / 7, 1)

  // Landing discs must not move or resize the board.
  for (const n of [1, 1, 2, 2, 3, 3, 4]) await column(page, n).click()
  await expect(page.locator('.status')).toHaveText(/wins/)
  expect(await board.boundingBox()).toEqual(before)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
})
