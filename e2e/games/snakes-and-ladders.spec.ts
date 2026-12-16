import { expect, test, type Page } from '@playwright/test'

/** Walks the three setup screens into a hot-seat game for two people. */
async function startHotSeat(page: Page) {
  await page.goto('/#/game/snakes-and-ladders')

  // The setup sequence from docs/snakes-and-ladders.html: number of players,
  // who each seat is, then the board and rules -- left at the plain game.
  await page.getByRole('button', { name: '2 players' }).click()
  await page
    .getByRole('group', { name: 'Player 2 is played by' })
    .getByRole('button', { name: 'Person' })
    .click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Start' }).click()
}

function board(page: Page) {
  return page.getByRole('list', { name: 'Snakes and Ladders board' })
}

test('plays the first roll of hot-seat Snakes and Ladders', async ({
  page,
}) => {
  await startHotSeat(page)

  // Proves the lazy chunk resolved, not just that the route changed.
  await expect(board(page)).toBeVisible()
  await expect(board(page).getByRole('listitem')).toHaveCount(100)

  const status = page.locator('.status')
  await expect(status).toHaveText("Player 1's turn — press Roll.")

  await page.getByRole('button', { name: 'Roll the die' }).click()
  await expect(status).toHaveText(/^Player 1 rolled \d/)
  // The token steps square by square; the turn passes once it has arrived.
  await expect(status).toHaveText(/Player 2's turn/)
  await expect(
    page.getByRole('listitem').filter({ hasText: /Player 1 here/ }),
  ).toHaveCount(1)

  // The endgame row is reserved but out of reach until the game ends.
  await expect(page.getByRole('button', { name: 'Play Again' })).toBeHidden()
})

test('the board does not move when a token moves', async ({ page }) => {
  await startHotSeat(page)
  const before = await board(page).boundingBox()
  const square = board(page).getByRole('listitem').first()
  const squareBefore = await square.boundingBox()

  await page.getByRole('button', { name: 'Roll the die' }).click()
  await expect(page.locator('.status')).toHaveText(/Player 2's turn/)

  expect(await board(page).boundingBox()).toEqual(before)
  expect(await square.boundingBox()).toEqual(squareBefore)
})

test('the board stays square at the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 600 })
  await startHotSeat(page)

  const box = await board(page).boundingBox()
  expect(box).not.toBeNull()
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1)

  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  )
  expect(scrollWidth).toBeLessThanOrEqual(400)
})
