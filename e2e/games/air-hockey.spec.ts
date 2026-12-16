import { expect, test, type Page } from '@playwright/test'

/**
 * Walks the setup from docs/air-hockey.html -- mode (with the "First to"
 * choice), the coin toss (no difficulty screen for hot-seat), then the mallet
 * colour -- onto the table. Whoever wins the toss, the colour screen appears
 * in hot-seat play.
 */
async function start(page: Page) {
  await page.goto('/#/game/air-hockey')
  await page.getByRole('button', { name: 'First to 3 goals' }).click()
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Rust', exact: true }).click()
  const table = page.getByRole('application', { name: 'Air hockey table' })
  await expect(table).toBeVisible()
  return table
}

test('serves, goes live, and moves a mallet by keyboard', async ({ page }) => {
  const table = await start(page)
  const status = page.locator('.status')
  await expect(status).toHaveText(/serves — get ready\./)
  await expect(status).toHaveText('Play!')

  const mallet = page.locator('.mallet.side-0')
  const before = Number(await mallet.getAttribute('data-x'))
  await table.focus()
  await page.keyboard.down('ArrowLeft')
  await expect
    .poll(async () => Number(await mallet.getAttribute('data-x')))
    .toBeLessThan(before - 10)
  await page.keyboard.up('ArrowLeft')

  // Pause is announced and freezes play.
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(status).toHaveText('Paused.')

  // The endgame row is reserved but out of reach until the match ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the table keeps its shape at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  const table = await start(page)
  const box = await table.boundingBox()
  expect(box).not.toBeNull()
  if (!box) return
  expect(box.height / box.width).toBeCloseTo(1.5, 1)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
})
