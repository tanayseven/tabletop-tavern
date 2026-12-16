import { expect, test, type Page } from '@playwright/test'

/**
 * The setup sequence from docs/darts.html: mode, the game options (501 and
 * first to 1 leg are preselected), the coin toss, then the throwing order.
 * In hot-seat play the order screen appears whoever wins the toss.
 */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/darts')
  await page.getByRole('button', { name: 'Player vs Player' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Heads' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Throw first' }).click()
}

function board(page: Page) {
  return page.getByRole('button', { name: /^Dartboard/ })
}

test('throws the first dart of hot-seat Darts', async ({ page }) => {
  await startHotSeat(page)

  const status = page.locator('.status')
  await expect(status).toHaveText(
    /^Player [12] to throw — 501 left, 3 darts to throw\.$/,
  )
  const before = await status.textContent()

  await page.getByRole('combobox', { name: 'Aim at' }).selectOption('T20')
  await expect(page.getByText('Aim: Treble 20.')).toBeVisible()
  await page.getByRole('button', { name: 'Throw', exact: true }).click()

  // The dart flies for about a third of a second, then the status names what
  // it hit and one dart fewer is left.
  await expect(status).not.toHaveText(before!)
  await expect(status).toHaveText(/2 darts to throw\.$/)
  await expect(page.getByText(/^This visit: \S+ \(\d+\)$/)).toBeVisible()

  // The endgame row is reserved but out of reach until the match ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('a tap moves the aim but never throws', async ({ page }) => {
  await startHotSeat(page)
  const status = page.locator('.status')
  const before = await status.textContent()

  // The centre of the board is the bull.
  await board(page).click()
  await expect(page.getByText('Aim: Bull.')).toBeVisible()
  await expect(status).toHaveText(before!)
  await expect(page.getByText('This visit: no darts yet')).toBeVisible()
})

test('the board is square and does not move when a dart lands', async ({
  page,
}) => {
  await startHotSeat(page)
  const first = (await board(page).boundingBox())!
  expect(Math.abs(first.width - first.height)).toBeLessThan(1)

  await page.getByRole('button', { name: 'Throw', exact: true }).click()
  await expect(page.locator('.status')).toHaveText(/2 darts to throw\.$/)

  const after = (await board(page).boundingBox())!
  expect(after).toEqual(first)
})
