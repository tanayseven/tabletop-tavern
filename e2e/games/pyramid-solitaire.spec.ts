import { expect, test } from '@playwright/test'

/**
 * A smoke test of Pyramid Solitaire through the real build: choose the passes,
 * turn the stock, and see the status line follow. The rules themselves are
 * covered by the unit tests; this only proves the chunk loads, the clicks are
 * wired and the table fits.
 */

test('plays a turn of Pyramid Solitaire', async ({ page }) => {
  await page.goto('/#/game/pyramid-solitaire')

  // The only setup step: the passes. There is no mode, toss or mark.
  await page.getByRole('button', { name: 'Standard' }).click()

  const table = page.getByRole('group', { name: 'Pyramid Solitaire table' })
  await expect(table).toBeVisible()
  await expect(table.locator('.pyramid button')).toHaveCount(28)

  const status = page.locator('.status')
  await expect(status).toHaveText(
    'Pick two cards that add up to 13, or a King on its own.',
  )

  // Turning the stock works on any deal still in play, whatever the shuffle.
  // (A deal lost before the first click would need every King buried and no
  // pair anywhere within reach; the status check above would catch it.)
  await table.getByRole('button', { name: /^Stock, 24 cards/ }).click()
  await expect(status).toHaveText(/^Turned the .+ onto the waste\.$/)
  await expect(
    table.getByRole('button', { name: /^Stock, 23 cards/ }),
  ).toBeVisible()

  // Undo takes the turn back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status).toHaveText('Undone.')
})

test('turning the stock leaves the pyramid where it was', async ({ page }) => {
  await page.goto('/#/game/pyramid-solitaire')
  await page.getByRole('button', { name: 'Relaxed' }).click()
  const table = page.getByRole('group', { name: 'Pyramid Solitaire table' })
  const top = table.getByRole('button', { name: /, row 1 card 1, / })
  const before = await top.boundingBox()

  // The status line and the waste change; the pyramid must not move.
  for (let i = 0; i < 5; i++) {
    const stock = table.getByRole('button', { name: /^Stock, \d+ cards/ })
    if (!(await stock.isVisible())) break
    await stock.click()
  }
  expect(await top.boundingBox()).toEqual(before)
})

test('the Pyramid Solitaire screen fits the smallest supported window', async ({
  page,
}) => {
  // 400x600 is the Tauri window minimum. The whole screen should fit without
  // scrolling, with every available card at least 45px wide.
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/pyramid-solitaire')
  await page.getByRole('button', { name: 'Strict' }).click()
  const table = page.getByRole('group', { name: 'Pyramid Solitaire table' })
  await expect(table).toBeVisible()

  // The game host scrolls inside its stage, not the document, so check both.
  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return (
      document.documentElement.scrollWidth > window.innerWidth ||
      document.documentElement.scrollHeight > window.innerHeight ||
      stage.scrollHeight > stage.clientHeight ||
      stage.scrollWidth > stage.clientWidth
    )
  })
  expect(scrolls).toBe(false)

  const card = await table.locator('.card.available').first().boundingBox()
  expect(card!.width).toBeGreaterThanOrEqual(45)
})
