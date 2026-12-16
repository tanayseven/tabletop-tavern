import { expect, test, type Page } from '@playwright/test'

/** The setup sequence from docs/hearts.html: difficulty, then length. */
async function setUp(page: Page) {
  await page.goto('/#/game/hearts')
  await page.getByRole('button', { name: 'Easy', exact: true }).click()
  await page.getByRole('button', { name: 'To 50 points' }).click()
}

test('passes three cards and plays a card of Hearts', async ({ page }) => {
  await setUp(page)

  await expect(page.getByRole('group', { name: 'Hearts table' })).toBeVisible()
  const hand = page.getByRole('group', { name: 'Your hand' })
  await expect(hand.getByRole('button')).toHaveCount(13)

  const status = page.getByRole('status')
  await expect(status).toHaveText(/pass to West \(0 of 3 chosen\)/)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()

  // The first hand always passes: any three cards will do.
  for (let i = 0; i < 3; i++) await hand.getByRole('button').nth(i).click()
  await expect(status).toHaveText(/3 of 3 chosen/)
  await page.getByRole('button', { name: 'Pass 3 cards' }).click()
  await expect(status).toHaveText(/passed you/)

  // Whoever holds the 2♣, the turn comes round to you within one trick.
  await expect(status).toHaveText(/Your (turn|lead)/, { timeout: 5_000 })
  const before = await status.textContent()

  // Every card you may play is an enabled button without the dashed edge.
  const playable = hand.locator('button:not(.unplayable)')
  await playable.first().click()
  await expect(hand.getByRole('button')).toHaveCount(12)
  await expect(status).not.toHaveText(before!)
})

test('the table and hand fit the smallest window without scrolling sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await setUp(page)

  const table = await page
    .getByRole('group', { name: 'Hearts table' })
    .boundingBox()
  expect(table).not.toBeNull()
  // Square, and about 270px across at this size.
  expect(Math.abs(table!.width - table!.height)).toBeLessThan(1)
  expect(table!.width).toBeGreaterThan(240)

  const scrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(scrollsSideways).toBe(false)
})
