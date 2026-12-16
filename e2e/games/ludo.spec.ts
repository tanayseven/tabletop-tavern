import { expect, test } from '@playwright/test'

test('plays the opening turn of a hot-seat game of Ludo', async ({ page }) => {
  await page.goto('/#/game/ludo')

  // The setup sequence from docs/ludo.html: number of players, who sits
  // where, then the opening roll. With no computer seat there is no
  // difficulty screen.
  await page.getByRole('button', { name: '2 players' }).click()
  await page
    .getByRole('group', { name: 'Amber' })
    .getByRole('button', { name: 'Person' })
    .click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Roll for first turn' }).click()
  await expect(page.getByText(/goes first\.$/)).toBeVisible()
  await page.getByRole('button', { name: 'Start' }).click()

  // Proves the lazy chunk resolved, not just that the route changed.
  const board = page.getByRole('group', { name: 'Ludo board' })
  await expect(board).toBeVisible()
  await expect(board.getByRole('button')).toHaveCount(8)

  const status = page.locator('.status .prompt')
  const before = await status.textContent()
  expect(before).toMatch(/turn — roll the die\.$/)

  // The die is random, so either a token lights up to be chosen or, without
  // a 6, the turn passes. Either way the status line changes.
  await page.getByRole('button', { name: 'Roll' }).click()
  await expect(status).not.toHaveText(before!)
  await expect(
    page.getByRole('img', { name: /^Die shows [1-6]$/ }),
  ).toBeVisible()

  const movable = board.getByRole('button', { name: /can move$/ })
  if ((await movable.count()) > 0) {
    await movable.first().click()
    await expect(status).toHaveText(/roll the die\.$/)
  }

  // Nobody has won, so the endgame row keeps its space but stays hidden.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('keeps the Ludo board square at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/ludo')

  await page.getByRole('button', { name: '4 players' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Easy' }).click()
  await page.getByRole('button', { name: 'Roll for first turn' }).click()
  await page.getByRole('button', { name: 'Start' }).click()

  const box = await page
    .getByRole('group', { name: 'Ludo board' })
    .boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
