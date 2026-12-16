import { expect, test, type Page } from '@playwright/test'

/** The setup sequence from docs/carrom.html, hot-seat, Player 1 as White. */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/carrom')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  // Whoever won the toss picks; White always breaks.
  await page.getByRole('button', { name: 'White', exact: true }).click()
}

test('breaks the pack in hot-seat Carrom', async ({ page }) => {
  await startHotSeat(page)

  const board = page.getByRole('img', { name: /^Carrom board/ })
  await expect(board).toBeVisible()

  const status = page.locator('.status')
  await expect(status).toHaveText(/\(White\) to break\. Break attempt 1 of 3/)

  // Full power straight up the middle always reaches the pack.
  await page.getByRole('checkbox', { name: 'Instant result' }).check()
  const power = page.getByRole('slider', { name: 'Power' })
  await power.focus()
  await power.press('End')
  await page.getByRole('button', { name: 'Strike' }).click()

  await expect(status).not.toHaveText(/Break attempt/)
  await expect(status).toHaveText(/pocketed/)

  // The end-of-board row is reserved but out of reach until a board ends.
  await expect(page.getByRole('button', { name: 'Next board' })).toBeHidden()
})

test('the board stays square, still and unscrolled at the smallest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const board = page.getByRole('img', { name: /^Carrom board/ })
  const before = await board.boundingBox()
  expect(before).not.toBeNull()
  expect(Math.abs(before!.width - before!.height)).toBeLessThan(1)
  expect(before!.width).toBeCloseTo(330, 0)

  await page.getByRole('checkbox', { name: 'Instant result' }).check()
  await page.getByRole('button', { name: 'Strike' }).click()
  await expect(page.locator('.status')).toHaveText(/pocketed/)
  expect(await board.boundingBox()).toEqual(before)

  // The game host scrolls its stage, not the document, so check both.
  const scrolls = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!
    return {
      sideways:
        document.documentElement.scrollWidth > window.innerWidth ||
        stage.scrollWidth > stage.clientWidth,
      down: stage.scrollHeight > stage.clientHeight,
    }
  })
  expect(scrolls).toEqual({ sideways: false, down: false })
})
