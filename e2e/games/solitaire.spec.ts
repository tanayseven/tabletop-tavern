import { expect, test } from '@playwright/test'

/**
 * A smoke test of Solitaire through the real build: choose the draw, play a
 * card, and see the status line follow. The rules themselves are covered by
 * the unit tests; this only proves the chunk loads and the clicks are wired.
 */

test('plays a card of Solitaire', async ({ page }) => {
  await page.goto('/#/game/solitaire')

  // The only setup step: the draw. There is no mode, toss or mark.
  await page.getByRole('button', { name: 'Draw One' }).click()

  const table = page.getByRole('group', { name: 'Solitaire table' })
  await expect(table).toBeVisible()
  await expect(page.getByLabel('Moves: 0')).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText('Select a card, then where it should go.')

  // Drawing always works on a fresh deal, whatever the shuffle.
  await table.getByRole('button', { name: /^Stock, 24 cards/ }).click()
  await expect(page.getByLabel('Moves: 1')).toBeVisible()
  await expect(
    table.getByRole('button', { name: /^Stock, 23 cards/ }),
  ).toBeVisible()

  // Selecting the card just drawn changes the status line.
  await table.getByRole('button', { name: /^Waste, / }).click()
  await expect(status).toHaveText(/^Selected /)

  // Undo takes the draw back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByLabel('Moves: 0')).toBeVisible()
  await expect(status).toHaveText('Undone.')
})

test('the Solitaire table fits the smallest supported window', async ({
  page,
}) => {
  // 400x600 is the Tauri window minimum. Seven columns must fit across it
  // without a sideways scroll, with cards showing only their corner index.
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto('/#/game/solitaire')
  await page.getByRole('button', { name: 'Draw Three' }).click()
  await expect(
    page.getByRole('group', { name: 'Solitaire table' }),
  ).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth,
  )
  expect(overflow).toBeLessThanOrEqual(400)
})
