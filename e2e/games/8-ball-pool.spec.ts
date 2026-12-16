import { expect, test } from '@playwright/test'

test('breaks a hot-seat rack of 8-Ball Pool', async ({ page }) => {
  await page.goto('/#/game/8-ball-pool')

  // The setup sequence from docs/8-ball-pool.html: mode, the coin toss (no
  // difficulty screen for hot-seat), then the toss winner's break choice.
  // Whoever wins the toss, that screen appears in hot-seat play.
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByRole('heading', { name: /who breaks\?/ }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Break', exact: true }).click()

  const table = page.getByRole('application')
  await expect(table).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(/^Player [12] to break/)
  const before = await status.textContent()

  // The endgame row is reserved but out of reach until the rack ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()

  // Straight up the table at full power, from the head spot.
  await page.getByRole('slider', { name: 'Power' }).fill('100')
  await page.getByRole('button', { name: 'Shoot' }).click()
  await expect(status).toHaveText('Balls rolling…')

  // The balls settle within forty seconds of play at most.
  await expect(status).not.toHaveText('Balls rolling…', { timeout: 45_000 })
  await expect(status).not.toHaveText(before ?? '')
})

test('the table keeps its shape at the smallest window, with no scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/8-ball-pool')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Break', exact: true }).click()

  const box = await page.getByRole('application').boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.height / box!.width - 107 / 57)).toBeLessThan(0.01)

  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return (
      document.documentElement.scrollWidth > window.innerWidth ||
      stage.scrollHeight > stage.clientHeight ||
      stage.scrollWidth > stage.clientWidth
    )
  })
  expect(scrolls).toBe(false)
})
